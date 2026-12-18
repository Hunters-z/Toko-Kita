import * as React from "react"
import { cn } from "@/lib/utils"

// Sama dengan Input (token, radius, hover/fokus/error/disabled) —
// hanya tinggi minimum dan resize yang membedakan.
const Textarea = React.forwardRef(({ className, ...props }, ref) => (
  <textarea
    className={cn(
      "flex min-h-[76px] w-full rounded-lg border border-input bg-card px-3.5 py-2.5 text-sm leading-relaxed text-foreground transition-[border-color,box-shadow,background-color] duration-150 placeholder:text-muted-foreground/70 hover:border-muted-foreground/40 focus-visible:border-primary focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-primary/20 aria-[invalid=true]:border-destructive aria-[invalid=true]:ring-[3px] aria-[invalid=true]:ring-destructive/20 aria-[invalid=true]:focus-visible:border-destructive aria-[invalid=true]:focus-visible:ring-destructive/25 disabled:cursor-not-allowed disabled:bg-muted/50 disabled:opacity-50",
      className
    )}
    ref={ref}
    {...props}
  />
))
Textarea.displayName = "Textarea"

export { Textarea }
