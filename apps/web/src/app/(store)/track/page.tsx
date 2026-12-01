import type { Metadata } from "next";
import { TrackForm } from "./track-form";

export const metadata: Metadata = { title: "Track an order" };

export default function TrackPage() {
  return (
    <main className="wrap narrow">
      <h1>Track an order</h1>
      <p>Enter your order number and the mobile number you ordered with. It works for website and WhatsApp orders.</p>
      <TrackForm />
    </main>
  );
}
