import { useCountUp } from "@/hooks/useCountUp"

/**
 * Angka statistik yang menghitung naik saat masuk viewport.
 *
 * Nilai boleh berupa teks (mis. "60") karena statistik landing berasal dari
 * CMS; kalau isinya bukan angka, teksnya ditampilkan apa adanya.
 */
export function CountUpNumber({
  value,
  duration = 1400,
}: {
  value: number | string
  duration?: number
}) {
  const numeric = typeof value === "number" ? value : Number.parseInt(value, 10)
  const isNumeric = Number.isFinite(numeric)
  const { ref, count } = useCountUp(isNumeric ? numeric : 0, duration)

  if (!isNumeric) {
    return <span ref={ref}>{value}</span>
  }

  return <span ref={ref}>{count.toLocaleString("id-ID")}</span>
}
