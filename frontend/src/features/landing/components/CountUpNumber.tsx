import { useCountUp } from "@/hooks/useCountUp"

export function CountUpNumber({ value, duration = 1400 }: { value: number; duration?: number }) {
  const { ref, count } = useCountUp(value, duration)

  return <span ref={ref}>{count.toLocaleString("id-ID")}</span>
}
