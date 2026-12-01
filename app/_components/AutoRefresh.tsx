'use client'
import { useEffect } from 'react'
import { useRouter } from 'next/navigation'

// Re-renders the current page every few seconds while a background refresh is running.
export default function AutoRefresh({ every = 5000 }: { every?: number }) {
  const router = useRouter()
  useEffect(() => {
    const t = setInterval(() => router.refresh(), every)
    return () => clearInterval(t)
  }, [router, every])
  return null
}
