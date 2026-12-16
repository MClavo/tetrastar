import {
  connectionError,
  createNode,
  type NodeType,
  type Variable,
} from "../domain/blueprint";
import { variableError } from "../domain/templates";
import { editor } from "./editor.store";

export function renameBlueprint(name: string) {
  editor.setState(({ blueprint }) => {
    blueprint.name = name;
  });
}
export function addNode(type: NodeType, position: { x: number; y: number }) {
  const id = crypto.randomUUID();
  editor.setState((state) => {
    const node = createNode(id, type, ++state.issued[type]);
    state.blueprint.nodes[id] =
      node.type === "Input"
        ? { ...node, variables: [...node.variables] }
        : node;
    state.layout[id] = { position: { ...position } };
    state.selectedId = id;
    state.error = null;
  });
  return id;
}
export function renameNode(id: string, name: string) {
  editor.setState(({ blueprint }) => {
    const node = blueprint.nodes[id];
    if (node) node.name = name;
  });
}
export function setPrompt(id: string, prompt: string) {
  editor.setState(({ blueprint }) => {
    const node = blueprint.nodes[id];
    if (node?.type === "Codex") node.prompt = prompt;
  });
}
export function setOutputTemplate(id: string, template: string) {
  editor.setState(({ blueprint }) => {
    const node = blueprint.nodes[id];
    if (node?.type === "Output") node.template = template;
  });
}

export function saveVariable(
  id: string,
  variable: Variable,
  original?: string,
) {
  editor.setState(({ blueprint }) => {
    const node = blueprint.nodes[id];
    if (
      node?.type !== "Input" ||
      variableError(node.variables, variable.name, original)
    )
      return;
    if (original === undefined) node.variables.push({ ...variable });
    else {
      const index = node.variables.findIndex((v) => v.name === original);
      if (index >= 0) node.variables[index] = { ...variable };
    }
  });
}

export function removeVariable(id: string, name: string) {
  editor.setState(({ blueprint }) => {
    const node = blueprint.nodes[id];
    if (node?.type === "Input")
      node.variables = node.variables.filter((v) => v.name !== name);
  });
}

export function connect(source: string, target: string) {
  editor.setState((state) => {
    state.error = connectionError(state.blueprint, source, target);
    if (!state.error)
      state.blueprint.links.push({ id: crypto.randomUUID(), source, target });
  });
  return editor.getState().error;
}
export function showConnectionError(message: string | null) {
  editor.setState((state) => {
    state.error = message;
  });
}
export function selectElement(id: string, selected: boolean) {
  editor.setState((state) => {
    if (selected) state.selectedId = id;
    else if (state.selectedId === id) state.selectedId = null;
    state.error = null;
  });
}
export function deleteElement(id: string) {
  editor.setState((state) => {
    const { blueprint } = state;
    delete blueprint.nodes[id];
    delete state.layout[id];
    blueprint.links = blueprint.links.filter(
      (link) => link.id !== id && link.source !== id && link.target !== id,
    );
    const selected = state.selectedId;
    if (
      selected &&
      !blueprint.nodes[selected] &&
      !blueprint.links.some((link) => link.id === selected)
    )
      state.selectedId = null;
    state.error = null;
  });
}
export function updateLayout(
  id: string,
  change: {
    position?: { x: number; y: number };
    dragging?: boolean;
    dimensions?: { width: number; height: number };
  },
) {
  editor.setState(({ layout }) => {
    const item = layout[id];
    if (!item) return;
    if (change.position) item.position = { ...change.position };
    if (change.dragging !== undefined) item.dragging = change.dragging;
    if (change.dimensions) item.measured = { ...change.dimensions };
  });
}
