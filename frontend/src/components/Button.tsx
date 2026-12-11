import { type ButtonHTMLAttributes, type ReactNode, forwardRef } from "react";

/** 按钮变体类型 */
export type ButtonVariant = "primary" | "secondary" | "ghost" | "accent" | "danger";

/** 按钮尺寸类型 */
export type ButtonSize = "sm" | "md" | "lg";

export interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  /** 按钮变体，决定视觉风格 */
  variant?: ButtonVariant;
  /** 按钮尺寸 */
  size?: ButtonSize;
  /** 是否显示加载状态 */
  loading?: boolean;
  /** 左侧图标 */
  icon?: ReactNode;
  /** 右侧图标 */
  iconRight?: ReactNode;
  /** 是否为纯图标按钮 */
  iconOnly?: boolean;
  /** 子元素 */
  children?: ReactNode;
}

/** 变体映射到 CSS 类名 */
const variantClasses: Record<ButtonVariant, string> = {
  primary: "btn-primary",
  secondary: "btn-secondary",
  ghost: "btn-ghost",
  accent: "btn-accent",
  danger: "btn-danger",
};

/** 尺寸映射到 CSS 类名 */
const sizeClasses: Record<ButtonSize, string> = {
  sm: "btn-sm",
  md: "",
  lg: "btn-lg",
};

/**
 * 按钮组件
 *
 * 遵循 Claude 设计系统规范，支持多种变体、尺寸和加载状态。
 * 使用 CSS 组件类（btn、btn-primary 等）实现样式。
 *
 * @example
 * ```tsx
 * <Button variant="primary" size="md">提交</Button>
 * <Button variant="danger" loading>删除中...</Button>
 * <Button variant="ghost" icon={<SaveIcon />}>保存</Button>
 * ```
 */
export const Button = forwardRef<HTMLButtonElement, ButtonProps>(
  (
    {
      variant = "primary",
      size = "md",
      loading = false,
      disabled = false,
      icon,
      iconRight,
      iconOnly = false,
      className = "",
      children,
      ...rest
    },
    ref,
  ) => {
    const classes = [
      "btn",
      variantClasses[variant],
      sizeClasses[size],
      loading && "btn-loading",
      iconOnly && "btn-icon",
      className,
    ]
      .filter(Boolean)
      .join(" ");

    return (
      <button
        ref={ref}
        className={classes}
        disabled={disabled || loading}
        aria-busy={loading || undefined}
        {...rest}
      >
        {!loading && icon}
        {!iconOnly && children}
        {!loading && iconRight}
      </button>
    );
  },
);

Button.displayName = "Button";
