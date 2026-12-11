import { Link } from "react-router-dom";

type EmptyStateProps = {
  title: string;
  description: string;
  actionLabel?: string;
  actionHref?: string;
};

export function EmptyState({ title, description, actionLabel, actionHref }: EmptyStateProps) {
  return (
    <div className="panel">
      <h3 className="text-xl font-medium text-slate-900">{title}</h3>
      <p className="mt-3 text-slate-600">{description}</p>
      {actionLabel && actionHref ? (
        <Link
          className="mt-5 inline-flex items-center justify-center rounded-2xl bg-emerald-600 px-5 py-2.5 text-sm font-medium text-white transition hover:bg-emerald-500"
          to={actionHref}
        >
          {actionLabel}
        </Link>
      ) : null}
    </div>
  );
}
