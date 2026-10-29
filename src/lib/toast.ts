import { toast as sonnerToast, type ExternalToast } from 'sonner';
import i18n from '@/i18n';

type Message = Parameters<typeof sonnerToast.success>[0];
function notice(
  kind: 'success' | 'error' | 'info' | 'warning',
  message: Message,
  options?: ExternalToast,
) {
  if (options?.description) return sonnerToast[kind](message, options);
  return sonnerToast[kind](i18n.t(`toast.${kind}`), { ...options, description: message });
}
/** Keep the action/result text as the description, with a localized status title. */
export const toast = {
  ...sonnerToast,
  success: (message: Message, options?: ExternalToast) => notice('success', message, options),
  error: (message: Message, options?: ExternalToast) => notice('error', message, options),
  info: (message: Message, options?: ExternalToast) => notice('info', message, options),
  warning: (message: Message, options?: ExternalToast) => notice('warning', message, options),
};
