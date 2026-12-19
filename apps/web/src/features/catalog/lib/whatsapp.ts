/**
 * Builds a WhatsApp click-to-chat link for an order message.
 *
 * `wa.me` takes the number as digits only, so any `+`, space or dash the operator
 * typed into the configuration is stripped here instead of reaching the URL. The
 * message is percent-encoded as the whole `text` value, so newlines, `×` and
 * accents survive the trip.
 */
export function whatsappOrderHref(phone: string, message: string): string {
  return `https://wa.me/${phone.replace(/\D/g, "")}?text=${encodeURIComponent(message)}`;
}
