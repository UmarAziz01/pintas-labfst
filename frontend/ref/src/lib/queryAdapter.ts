import {
  useMutation,
  useQuery,
  useQueryClient,
  type QueryKey,
} from "@tanstack/react-query"

// ============================================================
// useCrudQuery — wraps a localStorage read in useQuery for caching
// ============================================================

interface UseCrudQueryOptions<T> {
  key: QueryKey
  read: () => T
  initialData?: T
}

export function useCrudQuery<T>({
  key,
  read,
  initialData,
}: UseCrudQueryOptions<T>) {
  return useQuery<T>({
    queryKey: key,
    queryFn: () => read(),
    initialData: initialData ?? (read() as T),
    staleTime: Infinity,
    gcTime: Infinity,
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
  })
}

// ============================================================
// useCrudMutation — runs mutator, then invalidates query
// ============================================================

interface UseCrudMutationOptions<TVars> {
  mutator: (vars: TVars) => void
  invalidateKey: QueryKey
  onSuccess?: () => void
  onError?: (err: unknown) => void
}

export function useCrudMutation<TVars>({
  mutator,
  invalidateKey,
  onSuccess,
  onError,
}: UseCrudMutationOptions<TVars>) {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async (vars: TVars) => {
      // Mutator biasanya adalah mutasi react-query (useMutation.mutateAsync)
      // yang mengembalikan Promise. Await supaya onSuccess di bawah
      // baru jalan SETELAH backend selesai — kalau tidak, invalidasi
      // cache terjadi sebelum mutation benar-benar selesai.
      await mutator(vars)
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: invalidateKey })
      onSuccess?.()
    },
    onError: (err) => {
      // eslint-disable-next-line no-console
      console.error("[crud mutation]", err)
      onError?.(err)
    },
  })
}
