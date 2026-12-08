interface ProgressBarProps {
  /** Current value, in the same unit as `max`. */
  value: number;
  /** Upper bound of the progress bar. */
  max?: number;
  /** Accessible name announced with the native `progressbar` role. */
  label: string;
  className?: string;
}

/**
 * Native `<progress>` with the shared `.progress-bar` styling. Keeping the
 * native element gives assistive tech the current value and the max; the
 * visible caption stays next to the bar in the consuming component.
 */
export default function ProgressBar({ value, max = 100, label, className = "" }: ProgressBarProps) {
  return (
    <progress
      className={`progress-bar ${className}`.trim()}
      value={value}
      max={max}
      aria-label={label}
    />
  );
}
