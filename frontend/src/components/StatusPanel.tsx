import { useI18n } from "../i18n";

type StatusPanelProps = {
  title: string;
  loading: boolean;
  error: string | null;
};

export function StatusPanel({ title, loading, error }: StatusPanelProps) {
  const { t } = useI18n();

  if (!loading && !error) {
    return null;
  }

  return (
    <div className="panel">
      <p className="text-sm tracking-[0.1em] text-cyan-400">{title}</p>
      {loading ? <p className="mt-4 text-slate-300">{t("status_loading")}</p> : null}
      {error ? <p className="mt-4 text-rose-300">{error}</p> : null}
    </div>
  );
}
