import { useEffect, useState } from 'react'

/** The element's width in pixels, so graphs are drawn at their real size and text never shrinks.
 *  Keeps the element in state, so measuring starts even if it first appears on a later render. */
export function useWidth<T extends HTMLElement>() {
  const [element, ref] = useState<T | null>(null)
  const [width, setWidth] = useState(0)
  useEffect(() => {
    if (!element) return
    const observer = new ResizeObserver(([entry]) => setWidth(Math.floor(entry.contentRect.width)))
    observer.observe(element)
    return () => observer.disconnect()
  }, [element])
  return [ref, width, element] as const
}
