/** Create on the website: pictures and video need a graphics card, which the Pi does not have. */
export function WebCreateNotice() {
  return (
    <div className="h-full flex items-center justify-center p-6" data-testid="web-create-notice">
      <div className="max-w-md text-center space-y-2">
        <h1 className="t-title text-gray-900 dark:text-white">Pictures and video</h1>
        <p className="t-body text-gray-500">
          Making pictures and video needs a computer with a graphics card, and the Pi at home does not have one.
          Use the 2%Ai desktop app on a PC with a graphics card for this. Chat and Voice work here on the website.
        </p>
      </div>
    </div>
  )
}
