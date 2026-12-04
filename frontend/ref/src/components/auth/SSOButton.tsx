import { Button } from "@/components/ui/button"

export default function SSOButton() {
  const handleSSO = () => {
    // Logika redirect ke SSO OneGate / Authentik di sini
    console.log("Mengarahkan ke halaman SSO...")
  }

  return (
    <div className="mt-4 flex flex-col gap-4">
      <div className="relative">
        <div className="absolute inset-0 flex items-center">
          <span className="w-full border-t" />
        </div>
        <div className="relative flex justify-center text-xs uppercase">
          <span className="bg-background px-2 text-muted-foreground">Atau</span>
        </div>
      </div>
      <Button variant="outline" type="button" className="w-full" onClick={handleSSO}>
        Masuk dengan SSO
      </Button>
    </div>
  )
}