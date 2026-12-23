import { Spinner } from '@/components/spinner'

export function AdminPending() {
  return (
    <div className='flex min-h-svh items-center justify-center'>
      <Spinner className='size-6' />
    </div>
  )
}
