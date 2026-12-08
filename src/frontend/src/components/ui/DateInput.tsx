import { useEffect, useRef, useState } from "react";

interface DateInputProps {
  /** ISO `YYYY-MM-DD` value; empty when there is no date. */
  value: string;
  onChange: (value: string) => void;
  id?: string;
  required?: boolean;
  placeholder?: string;
  "aria-describedby"?: string;
  "aria-invalid"?: boolean | "false" | "true";
  "aria-errormessage"?: string;
}

function isoToDisplay(iso: string): string {
  const match = iso.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  return match ? `${match[3]}/${match[2]}/${match[1]}` : "";
}

function maskDate(raw: string): string {
  const pastedIso = raw.trim().match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (pastedIso) return `${pastedIso[3]}/${pastedIso[2]}/${pastedIso[1]}`;

  const digits = raw.replace(/\D/g, "").slice(0, 8);
  const day = digits.slice(0, 2);
  const month = digits.slice(2, 4);
  const year = digits.slice(4, 8);
  if (digits.length <= 2) return day;
  if (digits.length <= 4) return `${day}/${month}`;
  return `${day}/${month}/${year}`;
}

function displayToIso(display: string): string {
  const match = display.match(/^(\d{2})\/(\d{2})\/(\d{4})$/);
  if (!match) return "";

  const [, day, month, year] = match;
  const date = new Date(Date.UTC(Number(year), Number(month) - 1, Number(day)));
  if (
    date.getUTCFullYear() !== Number(year) ||
    date.getUTCMonth() !== Number(month) - 1 ||
    date.getUTCDate() !== Number(day)
  ) {
    return "";
  }

  return `${year}-${month}-${day}`;
}

/**
 * Date field with an explicit Argentine format.
 *
 * Native date inputs render in the browser locale, which can show
 * `mm/dd/yyyy`. This control keeps the form state in ISO but always displays
 * and accepts `dd/mm/yyyy`, including pasted ISO values.
 */
export default function DateInput({
  value,
  onChange,
  id,
  required = false,
  placeholder = "dd/mm/yyyy",
  ...aria
}: DateInputProps) {
  const [display, setDisplay] = useState(() => isoToDisplay(value));
  const focused = useRef(false);

  useEffect(() => {
    if (!focused.current) setDisplay(isoToDisplay(value));
  }, [value]);

  const handleChange = (event: React.ChangeEvent<HTMLInputElement>) => {
    const next = maskDate(event.target.value);
    setDisplay(next);
    onChange(displayToIso(next));
  };

  const handleBlur = () => {
    focused.current = false;
    const iso = displayToIso(display);
    if (iso) setDisplay(isoToDisplay(iso));
  };

  return (
    <input
      {...aria}
      id={id}
      type="text"
      inputMode="numeric"
      autoComplete="off"
      placeholder={placeholder}
      maxLength={10}
      required={required}
      value={display}
      onChange={handleChange}
      onFocus={() => {
        focused.current = true;
      }}
      onBlur={handleBlur}
      className="input"
    />
  );
}
