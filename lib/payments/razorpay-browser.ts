export type RazorpayCheckout = {
  open: () => void;
  on: (event: string, handler: (response: { error?: { description?: string } }) => void) => void;
};

export type RazorpayCtor = new (options: Record<string, unknown>) => RazorpayCheckout;

export function loadRazorpayCheckout(): Promise<RazorpayCtor> {
  const existing = (window as Window & { Razorpay?: RazorpayCtor }).Razorpay;
  if (existing) return Promise.resolve(existing);

  return new Promise((resolve, reject) => {
    const src = "https://checkout.razorpay.com/v1/checkout.js";
    const ready = document.querySelector(`script[src="${src}"]`);
    const finish = () => {
      const ctor = (window as Window & { Razorpay?: RazorpayCtor }).Razorpay;
      if (ctor) resolve(ctor);
      else reject(new Error("Razorpay Checkout failed to load."));
    };
    if (ready) {
      ready.addEventListener("load", finish);
      ready.addEventListener("error", () => reject(new Error("Razorpay Checkout failed to load.")));
      return;
    }
    const script = document.createElement("script");
    script.src = src;
    script.async = true;
    script.onload = finish;
    script.onerror = () => reject(new Error("Razorpay Checkout failed to load."));
    document.body.appendChild(script);
  });
}
