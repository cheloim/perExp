import { memo } from "react";
import SymbolicIcon from "../SymbolicIcon";
import { formatMoney } from "../../utils/format";

export const CardRow = memo(function CardRow({
  cardName,
  bank,
  total,
  cardType,
  holder,
  linkedAccountName,
}: {
  cardName: string;
  bank: string;
  total: number;
  cardType?: string;
  holder?: string;
  linkedAccountName?: string | null;
}) {
  const isAccount = !bank && !linkedAccountName;

  const renderIcon = () => {
    if (isAccount) {
      if (cardName.toLowerCase().includes("efectivo")) return "cash" as const;
      if (cardName.toLowerCase().includes("mercadopago") || cardName.toLowerCase().includes("mp"))
        return "smartphone" as const;
      return "bank" as const;
    }
    return "card" as const;
  };

  const getNetwork = (name: string): string => {
    const n = name.toLowerCase();
    if (n.includes("visa")) return "Visa";
    if (n.includes("mastercard") || n.includes("master card")) return "Mastercard";
    if (n.includes("amex") || n.includes("american express")) return "Amex";
    return name.split(" ")[0];
  };

  const network = getNetwork(cardName);
  const displayName = cardType === "debito" ? cardName : network;

  return (
    <div className="flex items-center justify-between py-2.5 px-1">
      <div className="flex items-center gap-3">
        <div
          className={`w-8 h-8 rounded-lg ${
            isAccount ? "bg-gnomeOrange5/10" : "bg-base-alt"
          } flex items-center justify-center text-xs`}
        >
          <SymbolicIcon name={renderIcon()} size={16} />
        </div>
        <div>
          <p className="text-sm font-medium text-primary leading-tight">
            {displayName}
            {bank ? ` | ${bank}` : ""}
          </p>
          {linkedAccountName && (
            <p className="text-xs text-[var(--color-success)] leading-tight">
              ↳ {linkedAccountName}
            </p>
          )}
          {holder && !linkedAccountName && (
            <p className="text-xs text-tertiary leading-tight">{holder}</p>
          )}
        </div>
      </div>
      <span className="text-sm font-semibold text-primary">{formatMoney(total, "ARS")}</span>
    </div>
  );
});
