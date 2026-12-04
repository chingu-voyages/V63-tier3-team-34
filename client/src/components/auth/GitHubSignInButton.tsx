import { cn } from 'cn'
import { Button } from '@/components/ui/button'
import { GitHubIcon } from '@/components/home/GitHubIcon'
import { githubLoginUrl } from '@/lib/auth'

/**
 * Starts a GitHub login and brings the browser back to `returnTo` afterwards. It is a plain
 * link, not a router `<Link>`: login is a full-page trip to the server and GitHub.
 */
export function GitHubSignInButton({
  returnTo,
  className,
}: {
  returnTo: string
  className?: string
}) {
  return (
    <Button
      asChild
      className={cn('bg-[#24292f] text-white hover:bg-[#32383f] hover:text-white', className)}
    >
      <a href={githubLoginUrl(returnTo)}>
        <GitHubIcon className="size-5" />
        Continue with GitHub
      </a>
    </Button>
  )
}
