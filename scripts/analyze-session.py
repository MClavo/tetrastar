#!/usr/bin/env python3
"""Read a Codex rollout JSONL locally; never execute logged commands."""
import argparse
import collections
import datetime as dt
import json
import re
import shlex
from pathlib import Path

FIELDS = ('input_tokens', 'cached_input_tokens', 'output_tokens',
          'reasoning_output_tokens', 'total_tokens')
READ = re.compile(r'\b(?:cat|sed|head|tail|nl|Get-Content)\b')
SEARCH = re.compile(r'\b(?:rg|grep|find|git\s+(?:grep|ls-files))\b')
TEST = re.compile(r'\b(?:vitest|playwright(?:\s+test|-cli)|npm\s+run\s+(?:test[\w:-]*|check[\w:-]*|verify|lint|typecheck|format:check))\b')
WRITE = re.compile(r'\b(?:apply_patch|write_file|edit_file|replace_file)\b')
PATCH_PATH = re.compile(r'^\*\*\* (?:Update|Add|Delete) File: (.+)$', re.M)
STOP_FAILURE = 'Tetrastar verification failed. Fix the following errors.'


def timestamp(value):
    try:
        return dt.datetime.fromisoformat(value.replace('Z', '+00:00'))
    except (AttributeError, ValueError):
        return None


def arguments(payload):
    raw = payload.get('arguments', payload.get('input', {}))
    if isinstance(raw, str):
        try:
            raw = json.loads(raw)
        except ValueError:
            return raw
    return raw if isinstance(raw, (str, dict)) else {}


def command(args):
    if isinstance(args, str):
        return args
    cmd = args.get('cmd', args.get('command', ''))
    if isinstance(cmd, list):
        return shlex.join(str(x) for x in cmd)
    return cmd if isinstance(cmd, str) else ''


def read_paths(args, cmd, name):
    """Only count explicit paths; shell parsing is deliberately conservative."""
    if isinstance(args, dict) and 'read' in name:
        path = args.get('file_path', args.get('path'))
        if isinstance(path, str):
            return [path]
    try:
        tokens = shlex.split(cmd)
    except ValueError:
        return []
    if not tokens:
        return []
    # Recognize simple cat/head/tail/nl/sed invocations, including pipe prefixes.
    # This is not a shell parser; quoted strings and complex pipelines can be missed.
    groups = [[]]
    for token in tokens:
        if token in (';', '&&', '||', '|', '&'):
            groups.append([])
        else:
            groups[-1].append(token)
    paths = []
    for group in groups:
        if not group or group[0] not in ('cat', 'head', 'tail', 'nl', 'sed', 'Get-Content'):
            continue
        for token in group[1:]:
            if token.startswith('-') or token.isdecimal() or re.fullmatch(r'\d*(?:,\d*)?[pqd]', token):
                continue
            if re.search(r'\.(?:[A-Za-z0-9_+-]{1,12})$', token) and not any(c in token for c in '*?<>$'):
                paths.append(token.removeprefix('./'))
    return paths


def rate_snapshot(payload):
    limits = payload.get('rate_limits')
    if not isinstance(limits, dict):
        return None
    result = {}
    for key in ('primary', 'secondary'):
        window = limits.get(key)
        if isinstance(window, dict) and isinstance(window.get('used_percent'), (float, int)):
            result[key] = {k: window.get(k) for k in ('used_percent', 'window_minutes', 'resets_at')}
    return result or None


def analyze(path):
    counts = collections.Counter()
    categories = collections.Counter()
    paths = collections.Counter()
    totals = None
    max_input = None
    first_input = None
    first, last, first_write = None, None, None
    first_rate, last_rate = None, None
    pending = {}
    known_ids = set()
    warnings = set()
    model_names = set()
    rounds = []
    batch = 0
    stop_failures = 0
    for line in path.open(encoding='utf-8'):
        try:
            row = json.loads(line)
            if not isinstance(row, dict):
                raise ValueError('not an object')
        except (ValueError, UnicodeError):
            counts['invalid_lines'] += 1
            continue
        counts['records'] += 1
        p = row.get('payload')
        if not isinstance(p, dict):
            counts['unknown_payloads'] += 1
            continue
        t = timestamp(row.get('timestamp'))
        if t:
            first = min(first, t) if first else t
            last = max(last, t) if last else t
        kind, typ = row.get('type'), p.get('type')
        if kind == 'turn_context' and isinstance(p.get('model'), str):
            model_names.add(p['model'])
        if kind == 'compacted':
            counts['compacted_records'] += 1
        if kind == 'event_msg' and typ == 'context_compacted':
            counts['compaction_events'] += 1
        if kind == 'event_msg' and typ == 'token_count':
            rate = rate_snapshot(p)
            if rate:
                first_rate = first_rate or rate
                last_rate = rate
            info = p.get('info') or {}
            total, recent = info.get('total_token_usage'), info.get('last_token_usage')
            if isinstance(total, dict):
                current = {key: total.get(key) for key in FIELDS}
                if current != totals:
                    if totals and any(isinstance(v, int) and isinstance(old := totals.get(k), int) and v < old for k, v in current.items()):
                        warnings.add('Cumulative counters decreased; possible fork/reset. Final totals may not represent the full file.')
                    # Changed cumulative snapshots are a proxy, not a verified inference count.
                    if any(isinstance(v, int) and v > 0 for v in current.values()):
                        counts['usage_updates'] += 1
                        if batch:
                            rounds.append(batch)
                            batch = 0
                        if isinstance(recent, dict) and isinstance(recent.get('input_tokens'), int):
                            n = recent['input_tokens']
                            first_input = n if first_input is None else first_input
                            max_input = n if max_input is None else max(max_input, n)
                    totals = current
            continue
        if kind != 'response_item':
            continue
        if typ == 'message' and p.get('role') == 'assistant':
            counts['assistant_message_items'] += 1
        if typ in ('function_call', 'custom_tool_call', 'local_shell_call', 'web_search_call'):
            call_id = p.get('call_id', p.get('id'))
            if call_id and call_id in known_ids:
                continue
            if call_id:
                known_ids.add(call_id)
            counts['tool_calls'] += 1
            batch += 1
            name = p.get('name', typ)
            args = arguments(p)
            cmd = command(args)
            if isinstance(args, dict) and 'session_id' in args and ('write_stdin' in name or 'poll' in name) and not args.get('chars'):
                category = 'poll'
            elif WRITE.search(name) or WRITE.search(cmd) or PATCH_PATH.search(cmd):
                category = 'write_attempt'
                first_write = first_write or t
            elif TEST.search(cmd):
                category = 'test_or_check'
            elif READ.search(cmd) or 'read_file' in name:
                category = 'read'
            elif SEARCH.search(cmd) or 'search' in name:
                category = 'search'
            else:
                category = 'unknown'
            categories[category] += 1
            if category == 'read':
                paths.update(read_paths(args, cmd, name))
            if call_id:
                pending[call_id] = category
        elif typ in ('function_call_output', 'custom_tool_call_output'):
            if p.get('call_id') in pending:
                counts['matched_tool_outputs'] += 1
    if batch:
        rounds.append(batch)
    uncached = None
    if totals and isinstance(totals['input_tokens'], int) and isinstance(totals['cached_input_tokens'], int):
        uncached = totals['input_tokens'] - totals['cached_input_tokens']
        if uncached < 0:
            warnings.add('Cached input exceeds total input; usage format needs inspection.')
            uncached = None
    # Count hook failure markers only in actual message/event content, not arbitrary tool output.
    # The marker is a heuristic; a subsequent correction cannot be established from the marker alone.
    with path.open(encoding='utf-8') as stream:
        for line in stream:
            try:
                row = json.loads(line)
            except ValueError:
                continue
            if not isinstance(row, dict):
                continue
            p = row.get('payload') or {}
            if not isinstance(p, dict):
                continue
            if row.get('type') == 'response_item' and p.get('type') == 'message' and p.get('role') in ('user', 'developer', 'system'):
                content = p.get('content', [])
                if STOP_FAILURE in json.dumps(content, ensure_ascii=False):
                    stop_failures += 1
            elif row.get('type') == 'event_msg' and p.get('type') in ('hook_completed', 'hook_event'):
                if STOP_FAILURE in json.dumps(p, ensure_ascii=False):
                    stop_failures += 1
    if totals is None:
        warnings.add('No cumulative token usage found.')
    warnings.add('Usage updates, read paths, tool batches, write attempts and hook markers are proxies; rollout formats vary.')
    warnings.add('No semantic classification of unnecessary reads or actual successful modifications is attempted.')
    def seconds(a, b):
        return round((b-a).total_seconds(), 3) if a and b else None
    rate_delta = {}
    for key in ('primary', 'secondary'):
        a, b = (first_rate or {}).get(key), (last_rate or {}).get(key)
        if a and b and a['resets_at'] is not None and a['resets_at'] == b['resets_at'] and a['window_minutes'] == b['window_minutes'] and b['used_percent'] >= a['used_percent']:
            rate_delta[key] = round(b['used_percent'] - a['used_percent'], 3)
    return {
        'session': path.name, 'models_observed': sorted(model_names),
        'tokens_final_cumulative': totals, 'uncached_input_tokens': uncached,
        'first_input_tokens_per_usage_update': first_input, 'max_input_tokens_per_usage_update': max_input,
        'counts': dict(counts), 'tool_categories_estimated': dict(categories),
        'explicit_read_paths_estimated': dict(paths), 'repeat_path_reads_estimated': sum(max(n-1, 0) for n in paths.values()),
        'tool_calls_between_usage_updates': rounds,
        'stop_hook_failure_markers_estimated': stop_failures,
        'elapsed_seconds_including_idle': seconds(first, last),
        'seconds_to_first_detected_write_attempt': seconds(first, first_write),
        'first_rate_limit_snapshot': first_rate, 'last_rate_limit_snapshot': last_rate,
        'same_window_quota_delta_percentage_points': rate_delta or None,
        'warnings': sorted(warnings),
    }


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('rollout', type=Path, nargs='+')
    args = parser.parse_args()
    results = [analyze(path) for path in args.rollout]
    print(json.dumps(results[0] if len(results) == 1 else results, indent=2, ensure_ascii=False))


if __name__ == '__main__':
    main()
