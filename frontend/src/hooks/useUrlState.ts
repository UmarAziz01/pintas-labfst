import { useCallback, useEffect } from "react"
import { useSearchParams } from "react-router-dom"

/**
 * State yang disimpan di query string URL.
 *
 * Nilai aktif selalu tercermin di URL, sehingga tab/filter tetap sama setelah
 * halaman di-refresh dan link yang dibagikan membuka state yang sama.
 */
export function useUrlState<T extends string>(
  key: string,
  allowed: readonly T[],
  fallback: T,
): [T, (value: T) => void] {
  const [searchParams, setSearchParams] = useSearchParams()

  const raw = searchParams.get(key)
  const current =
    raw && (allowed as readonly string[]).includes(raw) ? (raw as T) : fallback

  const setValue = useCallback(
    (next: T) => {
      setSearchParams(
        (prev) => {
          const params = new URLSearchParams(prev)
          params.set(key, next)
          return params
        },
        { replace: true },
      )
    },
    [key, setSearchParams],
  )

  // Param selalu tersedia supaya state aktif terbaca dari URL, even saat
  // pengguna membuka halaman untuk pertama kali.
  useEffect(() => {
    if (searchParams.get(key)) return
    setSearchParams(
      (prev) => {
        const params = new URLSearchParams(prev)
        params.set(key, fallback)
        return params
      },
      { replace: true },
    )
  }, [key, fallback, searchParams, setSearchParams])

  return [current, setValue]
}
