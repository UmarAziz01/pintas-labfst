type SpinnerSize = "sm" | "md" | "lg" | "xl" | "xxl" | "xxxl" | "xxxxl";

interface SpinnerProps {
  size?: SpinnerSize;
  className?: string;
  label?: string;
  showLabel?: boolean;
}

const sizeMap: Record<SpinnerSize, number> = {
  sm: 24,
  md: 40,
  lg: 64,
  xl: 96,
  xxl: 128,
  xxxl: 192,
  xxxxl: 256,
};

export function Spinner({
  size = "md",
  className = "",
  label = "Loading...",
  showLabel = false,
}: SpinnerProps) {
  const dimension = sizeMap[size];

  return (
    <div
      role="status"
      aria-label={label}
      className={`flex flex-col items-center justify-center gap-3 ${className}`}
    >
      <img
        src="/logo-baru.svg"
        alt="Loading"
        width={dimension}
        height={dimension}
        className="animate-pulse object-contain"
      />

      {showLabel && (
        <span className="text-sm text-muted-foreground">
          {label}
        </span>
      )}
    </div>
  );
}