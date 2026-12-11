import { type HTMLAttributes, type ReactNode } from "react";

/** 徽章变体类型 */
export type BadgeVariant = "default" | "primary" | "success" | "warning" | "error" | "info";

export interface BadgeProps extends HTMLAttributes<HTMLSpanElement> {
  /** 徽章变体，决定颜色风格 */
  variant?: BadgeVariant;
  /** 左侧图标 */
  icon?: ReactNode;
  /** 是否为圆点样式（无文本） */
  dot?: boolean;
  children?: ReactNode;
}

/** 变体映射到 CSS 类名 */
const variantClasses: Record<BadgeVariant, string> = {
  default: "badge-default",
  primary: "badge-primary",
  success: "badge-success",
  warning: "badge-warning",
  error: "badge-error",
  info: "badge-info",
};

/**
 * 徽章组件
 *
 * 遵循 Claude 设计系统规范，用于状态标记、分类标签等场景。
 * 使用 CSS 组件类（badge、badge-primary 等）实现样式。
 *
 * @example
 * ```tsx
 * <Badge variant="success">已完成</Badge>
 * <Badge variant="warning" icon={<ClockIcon />}>进行中</Badge>
 * <Badge variant="error" dot />
 * ```
 */
export function Badge({ variant = "default", icon, dot = false, className = "", children, ...rest }: BadgeProps) {
  const classes = ["badge", variantClasses[variant], dot && "badge-dot", className]
    .filter(Boolean)
    .join(" ");

  if (dot) {
    return <span className={classes} aria-hidden="true" {...rest} />;
  }

  return (
    <span className={classes} {...rest}>
      {icon}
      {children}
    </span>
  );
}
