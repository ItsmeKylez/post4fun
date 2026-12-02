import { Plus } from 'lucide-react'
import { Button } from '../ui/Button'

export function WelcomeSection() {
  return (
    <section className="flex flex-col gap-5 sm:flex-row sm:items-end sm:justify-between">
      <div>
        <p className="text-xs font-medium uppercase tracking-wider text-accent-300">Facebook Carousel Studio</p>
        <h1 className="mt-2 text-3xl font-semibold tracking-tight text-white sm:text-4xl">Welcome back</h1>
        <p className="mt-2 max-w-xl text-sm leading-6 text-slate-400 sm:text-base">
          Build photo and video carousel posts for your Facebook Pages. Publishing to Meta is not connected yet. This
          is the Phase 1 foundation.
        </p>
      </div>
      <Button to="/create" className="self-start sm:self-auto">
        <Plus className="size-4" aria-hidden /> Create post
      </Button>
    </section>
  )
}
