import { useState, useCallback, type ReactNode, type MouseEvent } from "react";

/**
 * 导航栏组件
 * 支持响应式设计，移动端自动折叠为汉堡菜单
 * 遵循 Claude 设计系统规范
 */

export type NavItem = {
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
  /** 点击回调（优先于 href） */
  onClick?: (e: MouseEvent<HTMLAnchorElement>) => void;
};

export type NavbarProps = {
  /** 品牌名称或 Logo */
  brand: ReactNode;
  /** 导航链接列表 */
  items: NavItem[];
  /** 右侧操作区 */
  actions?: ReactNode;
  /** 是否固定在顶部 */
  sticky?: boolean;
  /** 自定义类名 */
  className?: string;
};

export function Navbar({
  brand,
  items,
  actions,
  sticky = true,
  className = "",
}: NavbarProps) {
  const [mobileOpen, setMobileOpen] = useState(false);

  const toggleMobile = useCallback(() => {
    setMobileOpen((prev) => !prev);
  }, []);

  const closeMobile = useCallback(() => {
    setMobileOpen(false);
  }, []);

  const navbarClasses = ["navbar", sticky ? "navbar-sticky" : "", className]
    .filter(Boolean)
    .join(" ");

  return (
    <header className={navbarClasses}>
      {/* 主导航栏 */}
      <nav className="navbar-inner" aria-label="主导航">
        {/* 品牌区域 */}
        <div className="navbar-brand">{brand}</div>

        {/* 桌面端导航链接 */}
        <div className="navbar-links">
          {items.map((item) => (
            <a
              key={item.key}
              href={item.href}
              className={`navbar-link ${item.active ? "active" : ""}`}
              onClick={item.onClick}
            >
              {item.icon && <span className="navbar-link-icon">{item.icon}</span>}
              {item.label}
            </a>
          ))}
        </div>

        {/* 操作区 */}
        {actions && <div className="navbar-actions">{actions}</div>}

        {/* 移动端菜单按钮 */}
        <button
          className="navbar-menu-btn"
          onClick={toggleMobile}
          aria-label={mobileOpen ? "关闭菜单" : "打开菜单"}
          aria-expanded={mobileOpen}
        >
          {/* 汉堡/关闭图标 */}
          {mobileOpen ? (
            <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <line x1="18" y1="6" x2="6" y2="18" />
              <line x1="6" y1="6" x2="18" y2="18" />
            </svg>
          ) : (
            <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <line x1="3" y1="6" x2="21" y2="6" />
              <line x1="3" y1="12" x2="21" y2="12" />
              <line x1="3" y1="18" x2="21" y2="18" />
            </svg>
          )}
        </button>
      </nav>

      {/* 移动端菜单 */}
      <div className={`navbar-mobile ${mobileOpen ? "open" : ""}`}>
        {items.map((item) => (
          <a
            key={item.key}
            href={item.href}
            className={`navbar-link ${item.active ? "active" : ""}`}
            onClick={(e) => {
              item.onClick?.(e);
              closeMobile();
            }}
          >
            {item.icon && <span className="navbar-link-icon">{item.icon}</span>}
            {item.label}
          </a>
        ))}
      </div>
    </header>
  );
}
