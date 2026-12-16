import { useQuery } from '@tanstack/react-query'

export type Product = {
  id: string
  price: number
  tile: number | null
  image: string | null
  featured: boolean
  audience: 'kids' | 'family' | 'adults'
  category: 'play' | 'read' | 'home' | 'gifts'
  en: [string, string, string]
  fr: [string, string, string]
}

export type Catalog = {
  mode: 'preview' | 'test' | 'live'
  countries?: string[]
  products: Product[]
}

// Never display an obsolete built-in catalog when Studio is unavailable.
export function useCatalog() {
  return useQuery({
    queryKey: ['merchandise'],
    gcTime: 0,
    staleTime: 0,
    retry: 1,
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
    queryFn: async ({ signal }): Promise<Catalog> => {
      const response = await fetch('/api/shop', { signal, cache: 'no-store' })
      if (!response.ok) throw Error('Shop unavailable')
      const data = await response.json()
      if (!Array.isArray(data.products) || !['preview', 'test', 'live'].includes(data.mode))
        throw Error('Invalid catalog')
      return data
    },
  })
}
