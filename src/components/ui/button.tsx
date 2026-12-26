import * as React from "react";
import { Slot } from "@radix-ui/react-slot";
import { cva, type VariantProps } from "class-variance-authority";
import { cn } from "@/lib/utils";

const buttonVariants = cva(
  "inline-flex items-center justify-center gap-2 whitespace-nowrap rounded-lg text-sm font-medium transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500/60 focus-visible:ring-offset-2 focus-visible:ring-offset-white disabled:pointer-events-none disabled:opacity-50 active:scale-[0.98] cursor-pointer",
  {
    variants: {
      variant: {
        default:
          "bg-[#0e1013] text-white hover:bg-[#23272e] font-semibold shadow-sm",
        secondary:
          "bg-[#f3f4f6] text-[#111214] border border-[#e5e7eb] hover:bg-[#e8eaee]",
        outline:
          "border border-[#d1d5db] bg-white text-[#111214] hover:bg-[#f5f6f8]",
        ghost:
          "text-[#4b5563] hover:bg-[#f3f4f6] hover:text-[#111214]",
        destructive:
          "bg-red-50 text-red-700 border border-red-200 hover:bg-red-100",
        link: "text-emerald-700 underline-offset-4 hover:underline",
        mint:
          "bg-[#d7f5e8] text-[#065f46] border border-[#a7f3d0] hover:bg-[#bbf0da] font-semibold",
      },
      size: {
        default: "h-9 px-4 py-2",
        sm: "h-8 rounded-md px-3 text-xs",
        lg: "h-11 rounded-lg px-6 text-sm",
        icon: "h-9 w-9",
      },
    },
    defaultVariants: {
      variant: "default",
      size: "default",
    },
  }
);

export interface ButtonProps
  extends React.ButtonHTMLAttributes<HTMLButtonElement>,
    VariantProps<typeof buttonVariants> {
  asChild?: boolean;
}

const Button = React.forwardRef<HTMLButtonElement, ButtonProps>(
  ({ className, variant, size, asChild = false, ...props }, ref) => {
    const Comp = asChild ? Slot : "button";
    return (
      <Comp
        className={cn(buttonVariants({ variant, size, className }))}
        ref={ref}
        {...props}
      />
    );
  }
);
Button.displayName = "Button";

export { Button, buttonVariants };
