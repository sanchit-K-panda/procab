import { cva, type VariantProps } from "class-variance-authority";
import { motion, type HTMLMotionProps } from "framer-motion";
import { cn } from "@/lib/utils";

const buttonVariants = cva(
  "inline-flex items-center justify-center gap-1.5 border-2 border-[var(--ink)] font-bold uppercase tracking-wide transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--red)] focus-visible:ring-offset-1 disabled:pointer-events-none disabled:opacity-40 cursor-pointer select-none whitespace-nowrap",
  {
    variants: {
      variant: {
        primary:
          "bg-[var(--red)] text-white shadow-[3px_3px_0px_#0D0D0D] hover:bg-[#cf1910]",
        ink:
          "bg-[var(--ink)] text-white shadow-[3px_3px_0px_#E61E14] hover:bg-[#222222]",
        secondary:
          "bg-[var(--paper-bright)] text-[var(--ink)] shadow-[2px_2px_0px_#0D0D0D] hover:bg-[var(--paper-dim)]",
        ai:
          "bg-[var(--ink)] text-white shadow-[3px_3px_0px_#E61E14] hover:bg-[var(--red)] hover:shadow-[3px_3px_0px_#0D0D0D]",
        ghost:
          "border-transparent bg-transparent text-[var(--ink-soft)] hover:border-[var(--ink)] hover:bg-[var(--paper-bright)] hover:shadow-[2px_2px_0px_#0D0D0D]",
        danger:
          "bg-[var(--paper-bright)] text-[var(--red)] border-[var(--red)] shadow-[2px_2px_0px_#E61E14] hover:bg-[var(--red)] hover:text-white",
      },
      size: {
        sm: "h-7 px-2.5 text-[10.5px]",
        md: "h-8 px-3 text-[11px]",
        lg: "h-9 px-4 text-xs",
        icon: "h-8 w-8 p-0",
      },
    },
    defaultVariants: {
      variant: "secondary",
      size: "md",
    },
  },
);

export interface ButtonProps
  extends Omit<HTMLMotionProps<"button">, "ref">,
    VariantProps<typeof buttonVariants> {}

const BTN_SPRING = { type: "spring", stiffness: 520, damping: 28, mass: 0.6 } as const;

export function Button({
  className,
  variant,
  size,
  type = "button",
  disabled,
  ...props
}: ButtonProps) {
  return (
    <motion.button
      type={type}
      disabled={disabled}
      whileHover={disabled ? undefined : { x: -1, y: -1.5 }}
      whileTap={disabled ? undefined : { x: 1.5, y: 1.5, scale: 0.96 }}
      transition={BTN_SPRING}
      className={cn(buttonVariants({ variant, size }), className)}
      {...props}
    />
  );
}
