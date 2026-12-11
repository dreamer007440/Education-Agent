import { RESOURCE_TYPE_CONFIG } from "../resourceTypeLabels";

interface ResourceTypeIconProps {
  type: string;
  className?: string;
  showLabel?: boolean;
}

export function ResourceTypeIcon({ type, className = "h-4 w-4", showLabel = false }: ResourceTypeIconProps) {
  const config = RESOURCE_TYPE_CONFIG[type];
  if (!config) return null;

  const Icon = config.icon;

  return (
    <span className={`inline-flex items-center gap-1.5 ${config.color}`}>
      <Icon className={className} />
      {showLabel && <span className="text-sm">{config.label}</span>}
    </span>
  );
}

export function ResourceTypeBadge({ type }: { type: string }) {
  const config = RESOURCE_TYPE_CONFIG[type];
  if (!config) return null;

  const Icon = config.icon;

  return (
    <span
      className={`inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-xs font-medium ${config.bgColor} ${config.color}`}
    >
      <Icon className="h-3.5 w-3.5" />
      {config.label}
    </span>
  );
}
