/** Supabase returns at most 1,000 rows at a time, so read page by page. The query needs a fixed order. */
export async function fetchAll<T>(page: (from: number, to: number) => PromiseLike<{ data: T[] | null; error: { message: string } | null }>): Promise<T[]> {
  const size = 1000, all: T[] = []
  for (let from = 0; ; from += size) {
    const { data, error } = await page(from, from + size - 1)
    if (error) throw new Error(`Could not read records: ${error.message}`)
    all.push(...(data ?? []))
    if (!data || data.length < size) return all
  }
}
