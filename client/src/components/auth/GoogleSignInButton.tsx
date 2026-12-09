import { cn } from 'cn'
import { Button } from '@/components/ui/button'
import { GoogleIcon } from '@/components/home/GoogleIcon'
import { googleLoginUrl } from '@/lib/auth'

/**
 * Starts a Google login and brings the browser back to `returnTo` afterwards. Like the GitHub
 * button it is a plain link: login is a full-page trip to the server and Google.
 *
 * White with a grey border and the full-colour "G" is the look Google asks for on its sign-in
 * button, in light and dark themes alike.
 */
export function GoogleSignInButton({
  returnTo,
  className,
}: {
  returnTo: string
  className?: string
}) {
  return (
    <Button
      asChild
      className={cn(
        'border-[#747775] bg-white text-[#1f1f1f] hover:bg-[#f2f2f2] hover:text-[#1f1f1f]',
        className,
      )}
    >
      <a href={googleLoginUrl(returnTo)}>
        <GoogleIcon className="size-5" />
        Continue with Google
      </a>
    </Button>
  )
}
