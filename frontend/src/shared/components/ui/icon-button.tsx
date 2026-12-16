import type { ComponentProps } from "react";
import { Button } from "./button";
import { Tooltip, TooltipContent, TooltipTrigger } from "./tooltip";

type IconButtonProps = Omit<
  ComponentProps<typeof Button>,
  "size" | "aria-label"
> & {
  label: string;
  size?: "icon" | "icon-sm" | "icon-xs" | "icon-lg";
};

export function IconButton({
  label,
  size = "icon-sm",
  variant = "ghost",
  ...props
}: IconButtonProps) {
  return (
    <Tooltip>
      <TooltipTrigger
        render={
          <Button aria-label={label} size={size} variant={variant} {...props} />
        }
      />
      <TooltipContent>{label}</TooltipContent>
    </Tooltip>
  );
}
