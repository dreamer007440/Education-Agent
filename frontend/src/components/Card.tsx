import { type HTMLAttributes, type ReactNode, createContext, useContext } from "react";

/** 卡片变体类型 */
export type CardVariant = "default" | "elevated" | "filled" | "interactive" | "compact";

export interface CardProps extends HTMLAttributes<HTMLDivElement> {
  /** 卡片变体，决定视觉风格 */
  variant?: CardVariant;
  /** 子元素 */
  children?: ReactNode;
}

/** 卡片内部上下文，用于向子组件传递变体信息 */
interface CardContextValue {
  variant: CardVariant;
}

const CardContext = createContext<CardContextValue>({ variant: "default" });

/** 变体映射到 CSS 类名 */
const variantClasses: Record<CardVariant, string> = {
  default: "",
  elevated: "card-elevated",
  filled: "card-filled",
  interactive: "card-interactive",
  compact: "card-compact",
};

/**
 * 卡片组件
 *
 * 遵循 Claude 设计系统规范，支持多种变体。
 * 包含 CardHeader、CardBody、CardFooter 子组件用于结构化内容布局。
 *
 * @example
 * ```tsx
 * <Card variant="elevated">
 *   <CardHeader title="用户信息" description="基本资料" />
 *   <CardBody>内容区域</CardBody>
 *   <CardFooter>操作按钮</CardFooter>
 * </Card>
 * ```
 */
export function Card({ variant = "default", className = "", children, ...rest }: CardProps) {
  const classes = ["card", variantClasses[variant], className].filter(Boolean).join(" ");

  return (
    <CardContext.Provider value={{ variant }}>
      <div className={classes} {...rest}>
        {children}
      </div>
    </CardContext.Provider>
  );
}

/* ─── CardHeader ─── */

export interface CardHeaderProps extends HTMLAttributes<HTMLDivElement> {
  /** 标题文本 */
  title?: string;
  /** 描述文本 */
  description?: string;
  /** 标题右侧的操作区域 */
  action?: ReactNode;
  children?: ReactNode;
}

/**
 * 卡片头部组件
 *
 * @example
 * ```tsx
 * <CardHeader title="学习进度" description="本周概览" action={<Button size="sm">刷新</Button>} />
 * ```
 */
export function CardHeader({ title, description, action, className = "", children, ...rest }: CardHeaderProps) {
  const classes = ["card-header", className].filter(Boolean).join(" ");

  return (
    <div className={classes} {...rest}>
      {title || description || action ? (
        <div style={{ display: "flex", alignItems: "flex-start", justifyContent: "space-between" }}>
          <div>
            {title && <h3>{title}</h3>}
            {description && <p>{description}</p>}
          </div>
          {action}
        </div>
      ) : (
        children
      )}
    </div>
  );
}

/* ─── CardBody ─── */

export interface CardBodyProps extends HTMLAttributes<HTMLDivElement> {
  children?: ReactNode;
}

/**
 * 卡片内容区域组件
 */
export function CardBody({ className = "", children, ...rest }: CardBodyProps) {
  const classes = ["card-body", className].filter(Boolean).join(" ");

  return (
    <div className={classes} {...rest}>
      {children}
    </div>
  );
}

/* ─── CardFooter ─── */

export interface CardFooterProps extends HTMLAttributes<HTMLDivElement> {
  children?: ReactNode;
}

/**
 * 卡片底部组件
 *
 * 通常用于放置操作按钮或附加信息。
 */
export function CardFooter({ className = "", children, ...rest }: CardFooterProps) {
  const classes = ["card-footer", className].filter(Boolean).join(" ");

  return (
    <div className={classes} {...rest}>
      {children}
    </div>
  );
}
