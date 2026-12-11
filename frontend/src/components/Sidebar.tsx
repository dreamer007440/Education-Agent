import { useState, useCallback, type ReactNode, type MouseEvent } from "react";

/**
 * 侧边栏组件
 * 支持响应式设计：桌面端固定显示，移动端可折叠
 * 遵循 Claude 设计系统规范
 */

export type SidebarItem = {
  /** 导航项唯一标识 */
  key: string;
  /** 显示文本 */
  label: string;
  /** 链接地址 */
  href?: string;
  /** 是否为当前激活项 */
  active?: boolean;
  /** 左侧图标 */
  icon?: ReactNode;
  /** 点击回调 */
  onClick?: (e: MouseEvent<HTMLAnchorElement>) => void;
  /** 子导航项（支持二级菜单） */
  children?: SidebarItem[];
};

export type SidebarProps = {
  /** 侧边栏头部内容 */
  header?: ReactNode;
  /** 导航链接列表 */
  items: SidebarItem[];
  /** 底部内容 */
  footer?: ReactNode;
  /** 侧边栏宽度 */
  width?: number;
  /** 自定义类名 */
  className?: string;
};

export function Sidebar({
  header,
  items,
  footer,
  width = 240,
  className = "",
}: SidebarProps) {
  const [collapsed, setCollapsed] = useState(false);
  const [expandedKeys, setExpandedKeys] = useState<Set<string>>(new Set());

  const toggleCollapse = useCallback(() => {
    setCollapsed((prev) => !prev);
  }, []);

  const toggleExpand = useCallback((key: string) => {
    setExpandedKeys((prev) => {
      const next = new Set(prev);
      if (next.has(key)) {
        next.delete(key);
      } else {
        next.add(key);
      }
      return next;
    });
  }, []);

  const sidebarClasses = [
    "sidebar",
    collapsed ? "sidebar-collapsed" : "",
    className,
  ]
    .filter(Boolean)
    .join(" ");

  const sidebarStyle = { width: collapsed ? 64 : width };

  return (
    <aside className={sidebarClasses} style={sidebarStyle}>
      {/* 头部区域 */}
      {header && <div className="sidebar-header">{header}</div>}

      {/* 导航区域 */}
      <nav className="sidebar-nav" aria-label="侧边导航">
        <ul className="sidebar-list">
          {items.map((item) => (
            <SidebarNavItem
              key={item.key}
              item={item}
              collapsed={collapsed}
              expandedKeys={expandedKeys}
              onToggleExpand={toggleExpand}
            />
          ))}
        </ul>
      </nav>

      {/* 底部区域 */}
      {footer && <div className="sidebar-footer">{footer}</div>}

      {/* 折叠按钮 */}
      <button
        className="sidebar-toggle"
        onClick={toggleCollapse}
        aria-label={collapsed ? "展开侧边栏" : "折叠侧边栏"}
      >
        <svg
          width="16"
          height="16"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
          strokeLinecap="round"
          strokeLinejoin="round"
          style={{
            transform: collapsed ? "rotate(180deg)" : "none",
            transition: "transform var(--transition-fast)",
          }}
        >
          <polyline points="15 18 9 12 15 6" />
        </svg>
      </button>
    </aside>
  );
}

/**
 * 侧边栏导航项（内部组件）
 */
type SidebarNavItemProps = {
  item: SidebarItem;
  collapsed: boolean;
  expandedKeys: Set<string>;
  onToggleExpand: (key: string) => void;
};

function SidebarNavItem({
  item,
  collapsed,
  expandedKeys,
  onToggleExpand,
}: SidebarNavItemProps) {
  const hasChildren = item.children && item.children.length > 0;
  const isExpanded = expandedKeys.has(item.key);

  const handleClick = (e: MouseEvent<HTMLAnchorElement>) => {
    if (hasChildren) {
      e.preventDefault();
      onToggleExpand(item.key);
    } else {
      item.onClick?.(e);
    }
  };

  return (
    <li className="sidebar-item">
      <a
        href={item.href}
        className={`sidebar-link ${item.active ? "active" : ""}`}
        onClick={handleClick}
        title={collapsed ? item.label : undefined}
        aria-expanded={hasChildren ? isExpanded : undefined}
      >
        {item.icon && <span className="sidebar-link-icon">{item.icon}</span>}
        {!collapsed && (
          <>
            <span className="sidebar-link-label">{item.label}</span>
            {hasChildren && (
              <svg
                className="sidebar-link-arrow"
                width="16"
                height="16"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round"
                style={{
                  transform: isExpanded ? "rotate(90deg)" : "none",
                  transition: "transform var(--transition-fast)",
                }}
              >
                <polyline points="9 18 15 12 9 6" />
              </svg>
            )}
          </>
        )}
      </a>

      {/* 子菜单 */}
      {hasChildren && isExpanded && !collapsed && (
        <ul className="sidebar-sublist">
          {item.children!.map((child) => (
            <SidebarNavItem
              key={child.key}
              item={child}
              collapsed={false}
              expandedKeys={expandedKeys}
              onToggleExpand={onToggleExpand}
            />
          ))}
        </ul>
      )}
    </li>
  );
}
