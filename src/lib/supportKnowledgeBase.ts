import type { OrderRecord, TransactionRecord } from '../types';

export const SUPPORT_EMAIL = 'ellironforson@icloud.com';

export const WELCOME_MESSAGE_TEXT = `Welcome to GigaMart! 👋

Thank you for choosing GigaMart, your trusted destination for affordable mobile data bundles.

I’m the GigaMart Virtual Assistant, and I’m here to help you with deposits, data purchases, account verification, payments and other enquiries.

How can I assist you today?`;

export const LEVEL3_ESCALATION_TEXT = `I apologize that we haven’t been able to resolve your issue automatically.

Would you like us to connect you with a support agent or send your complaint to our support email?`;

export const CONVERSATION_ENDED_TEXT =
  'Conversation ended by GigaMart Agent. You are now back with the GigaMart Virtual Assistant — ask any basic question anytime, or tap "Speak with an agent" if you need human support again.';

export function isConversationEndedMessage(text: string): boolean {
  const normalized = (text || '').trim().toLowerCase();
  return (
    normalized === CONVERSATION_ENDED_TEXT.toLowerCase() ||
    normalized.startsWith('conversation ended by gigamart agent')
  );
}

export type OrderTroubleshootStatus = 'Pending' | 'Processing' | 'Failed' | 'Delivered';

export type KnowledgeMatch =
  | { kind: 'greeting'; reply: string }
  | { kind: 'thanks'; reply: string }
  | { kind: 'security_warning'; reply: string }
  | { kind: 'direct_agent' }
  | { kind: 'faq'; reply: string; topicId: string }
  | {
      kind: 'troubleshoot';
      flow: 'order_status' | 'payment_check' | 'verify_mismatch' | 'wrong_number';
      reply: string;
    }
  | { kind: 'escalate'; reply: string };

/**
 * Checks whether human agents are currently within GigaMart's live hours
 * (Monday - Sunday, 8:00 AM - 9:00 PM GMT / Ghana time).
 */
export function isWithinSupportHours(now: Date = new Date()): boolean {
  const gmtHour = now.getUTCHours();
  return gmtHour >= 8 && gmtHour < 21;
}

/**
 * Finds real matching order/transaction details ONLY when genuinely present
 * in the customer's history. Never invents statuses or records.
 */
export function findRelevantOrderSummary(
  orders: OrderRecord[],
  transactions: TransactionRecord[],
  queryOrRef?: string
): string | null {
  const cleanRef = (queryOrRef || '').trim().toLowerCase();

  if (cleanRef && cleanRef !== 'none' && cleanRef !== 'skip' && cleanRef !== 'n/a') {
    const matchedOrder = orders.find((o) =>
      [
        o.id,
        o.orderReference,
        o.transactionReference,
        o.paystackReference,
        o.purchaseId,
        o.recipient,
      ]
        .filter(Boolean)
        .some((field) => String(field).toLowerCase().includes(cleanRef))
    );
    if (matchedOrder) {
      return `Matched Order: ${matchedOrder.network} ${matchedOrder.planLabel} for ${matchedOrder.recipient} — Status: ${matchedOrder.status} (GHS ${matchedOrder.amount.toFixed(2)}, Ref: ${matchedOrder.orderReference || matchedOrder.id})`;
    }

    const matchedTx = transactions.find((tx) =>
      [tx.id, tx.reference, tx.description]
        .filter(Boolean)
        .some((field) => String(field).toLowerCase().includes(cleanRef))
    );
    if (matchedTx) {
      return `Matched Transaction: ${matchedTx.description} — GHS ${matchedTx.amount.toFixed(2)} (Ref: ${matchedTx.reference})`;
    }
    return null;
  }

  if (orders.length > 0) {
    const latest = orders[0];
    return `Latest Order on Account: ${latest.network} ${latest.planLabel} for ${latest.recipient} — Status: ${latest.status} (GHS ${latest.amount.toFixed(2)}, Ref: ${latest.orderReference || latest.id})`;
  }

  return null;
}

export function getOrderStatusTroubleshootReply(
  statusChoice: OrderTroubleshootStatus
): { reply: string; canEscalatePrompt: boolean } {
  switch (statusChoice) {
    case 'Pending':
      return {
        reply:
          'Your order is still being processed.\n\nPlease allow the processing system a few minutes to complete the transaction and refresh your Orders page. If the status still does not change, tap below so we can connect you with support.',
        canEscalatePrompt: true,
      };
    case 'Processing':
      return {
        reply:
          'Your order is currently in progress with the network.\n\nPlease wait a few minutes and check your recipient phone data balance again. If it remains unprocessed after some time, tap below for further help.',
        canEscalatePrompt: true,
      };
    case 'Failed':
      return {
        reply:
          'Because the order is marked Failed, please check your wallet balance and transaction history to confirm whether your funds were deducted or refunded.\n\nPlease do not repeat the payment if money was already deducted — keep your transaction reference and escalate below so our team can review it.',
        canEscalatePrompt: true,
      };
    case 'Delivered':
      return {
        reply:
          'We’re sorry for the inconvenience.\n\nPlease check these steps:\n1. Confirm the recipient’s phone number.\n2. Check the data balance on the recipient’s phone.\n3. Confirm that the selected network was correct.\n4. Wait briefly in case the network delayed updating the data balance.\n\nIf you still haven’t received the data, let us know below so our team can investigate your transaction.',
        canEscalatePrompt: true,
      };
  }
}

export function classifyCustomerMessage(
  raw: string,
  walletBalance?: number
): KnowledgeMatch {
  const text = raw.trim();
  const lower = text.toLowerCase();

  // Rule 6: Never ask for or accept OTPs, PINs, passwords, or full card numbers
  if (
    /\b(my\s+(pin|otp|password|cvv|card\s+number)|here\s+is\s+my\s+(pin|otp|password))\b/i.test(
      lower
    ) ||
    /\b\d{13,19}\b/.test(lower)
  ) {
    return {
      kind: 'security_warning',
      reply:
        'For your security, please never share your card PIN, OTP, password, CVV, or full card details in this chat or with anyone claiming to be GigaMart support.\n\nHow else can I assist you today?',
    };
  }

  // Explicit request to connect/speak directly with a human support agent
  if (
    /^(please\s+)?(i\s+(would\s+like|want|need)\s+to\s+|can\s+i\s+|let\s+me\s+|route(\s+me)?\s+to\s+|connect(\s+me)?\s+to\s+)?(speak|talk|chat|connect)\s+(with|to)\s+(a|an)?\s*(live\s+)?(support\s+)?(agent|human|representative|person|support|admin)[!.?\s]*$/i.test(
      lower
    )
  ) {
    return { kind: 'direct_agent' };
  }

  // Greetings
  if (
    /^(hi+|hello+|hey+|helo+|hullo+|hola|yo+|sup|good\s+(morning|afternoon|evening|day)|start|menu|help(\s+me)?|excuse\s+me|please|boss|sir|madam)[!.?\s]*$/i.test(
      lower
    )
  ) {
    return {
      kind: 'greeting',
      reply:
        'I’m the GigaMart Virtual Assistant! How can I assist you today? You can ask about creating an account, deposits, buying data, order tracking, phone verification, or any issue you are experiencing.',
    };
  }

  // Thanks / closing
  if (
    /^(thanks?|thank\s+you|thx|ok(ay)?|got\s+it|alright|cool|great|awesome|solved|sorted|all\s+good|bye|goodbye)[!.?\s]*$/i.test(
      lower
    )
  ) {
    return {
      kind: 'thanks',
      reply:
        'You’re welcome! I’m the GigaMart Virtual Assistant — let me know anytime if there is anything else I can help you with.',
    };
  }

  // ---------------- LEVEL 2: TROUBLESHOOTING CASES FIRST ----------------

  // D18: Number says verified, purchase says not verified
  if (
    (lower.includes('verified') && lower.includes('not verified')) ||
    (lower.includes('says verified') && lower.includes('purchase')) ||
    (lower.includes('verify') && lower.includes('still') && lower.includes('not'))
  ) {
    return {
      kind: 'troubleshoot',
      flow: 'verify_mismatch',
      reply:
        'We apologize for the inconvenience.\n\nTry the following:\n1. Log out of your GigaMart account.\n2. Log back in.\n3. Open your phone verification section.\n4. Check whether your number still displays as verified.\n5. Try placing your order again.\n\nDid that solve the issue?',
    };
  }

  // C15: Wrong phone number entered
  if (
    lower.includes('wrong number') ||
    lower.includes('wrong phone') ||
    lower.includes('mistake number') ||
    lower.includes('entered wrong') ||
    lower.includes('sent to wrong')
  ) {
    return {
      kind: 'troubleshoot',
      flow: 'wrong_number',
      reply:
        'Please contact support right away with your transaction reference.\n\nNote that orders that have already been successfully delivered may not be reversible. Would you like me to escalate this to a support agent or email support now?',
    };
  }

  // B7 & B8: Deposit didn't reflect OR payment failed & money deducted
  if (
    lower.includes('deducted') ||
    lower.includes('debited') ||
    lower.includes('charged twice') ||
    lower.includes('double charge') ||
    lower.includes('double payment') ||
    lower.includes("hasn't increased") ||
    lower.includes('not increased') ||
    lower.includes('not credited') ||
    lower.includes('not reflected') ||
    lower.includes("didn't reflect") ||
    lower.includes('did not reflect') ||
    lower.includes('payment failed') ||
    lower.includes('deposit failed') ||
    (lower.includes('deposited') && (lower.includes('not') || lower.includes('but')))
  ) {
    return {
      kind: 'troubleshoot',
      flow: 'payment_check',
      reply:
        'We’re sorry about that! Please don’t repeat the payment immediately.\n\nPlease check:\n1. Whether your payment was successful in your payment confirmation.\n2. Your transaction history in GigaMart.\n3. That you used the correct GigaMart account.\n4. Keep your transaction reference ready.\n\nDid that clarify your deposit, or do you still need support to investigate?',
    };
  }

  // C13, C14, C17: Data hasn't arrived, order pending, delivered but not received, paid but unprocessed
  const gbMatches = Array.from(lower.matchAll(/(\d+(?:\.\d+)?)\s*gb\b/g)).map((m) => m[1]);
  const hasGbMismatch = gbMatches.length >= 2 && gbMatches[0] !== gbMatches[1];
  if (
    hasGbMismatch ||
    /\b(not received|didn'?t receive|did not receive|haven'?t received|never received|hasn'?t arrived|not arrived|no data|received less|less data|wrong gb|wrong bundle|incomplete|partial|missing|still pending|says pending|stuck|unprocessed|hasn'?t been processed)\b/.test(
      lower
    ) ||
    (/\b(bought|paid|ordered)\b/.test(lower) && /\b(but|yet|still|not|never|no|nothing)\b/.test(lower))
  ) {
    return {
      kind: 'troubleshoot',
      flow: 'order_status',
      reply:
        'I’m sorry about that! Let’s check your order.\n\nCould you please check whether your order is marked as Pending, Processing, Failed or Delivered in your transaction history?',
    };
  }

  // ---------------- LEVEL 1: FAQ KNOWLEDGE BASE (A1 - E25) ----------------

  // A3: Forgot password
  if (
    lower.includes('forgot password') ||
    lower.includes('reset password') ||
    lower.includes('forgot my password') ||
    (lower.includes('password') && (lower.includes('forgot') || lower.includes('reset') || lower.includes('lost')))
  ) {
    return {
      kind: 'faq',
      topicId: 'A3',
      reply:
        'Here is how to reset your password:\n1. Go to the login page.\n2. Select Forgot Password.\n3. Follow the password-reset instructions sent to your email.\n4. Create a new password and log in again.\n\nIs there anything else I can help you with?',
    };
  }

  // A1: Create account
  if (
    lower.includes('create account') ||
    lower.includes('create a gigamart account') ||
    lower.includes('sign up') ||
    lower.includes('register') ||
    lower.includes('new account')
  ) {
    return {
      kind: 'faq',
      topicId: 'A1',
      reply:
        'Welcome to GigaMart! Follow these steps to create an account:\n1. Visit the GigaMart website.\n2. Click on Sign Up or Create Account.\n3. Enter the required registration details.\n4. Complete the verification process if requested.\n5. Log in to your new account.\n\nYou’re now ready to enjoy GigaMart services! Is there anything else I can help you with?',
    };
  }

  // A2: Log in
  if (
    lower.includes('log in') ||
    lower.includes('login') ||
    lower.includes('sign in')
  ) {
    return {
      kind: 'faq',
      topicId: 'A2',
      reply:
        'To log in to your GigaMart account:\n1. Visit the GigaMart website.\n2. Select Login.\n3. Enter your registered email address and password.\n4. Click Login.\n\nIs there anything else I can help you with?',
    };
  }

  // D20: Change verified phone number
  if (
    lower.includes('change') &&
    (lower.includes('verified') || lower.includes('phone') || lower.includes('number'))
  ) {
    return {
      kind: 'faq',
      topicId: 'D20',
      reply:
        'Visit your Profile Settings or phone verification section to check the available options. If you cannot update it there, our support team can assist you.\n\nIs there anything else I can help you with?',
    };
  }

  // D19: Buy data for another person's number
  if (
    lower.includes('another person') ||
    lower.includes('someone else') ||
    lower.includes('other number') ||
    lower.includes('different number') ||
    lower.includes('friend')
  ) {
    return {
      kind: 'faq',
      topicId: 'D19',
      reply:
        'Yes, you can purchase data for another person’s number provided the selected service allows purchases for other numbers. Always double-check the recipient’s number before confirming payment.\n\nIs there anything else I can help you with?',
    };
  }

  // A4: Verify phone number
  if (
    lower.includes('verify') &&
    (lower.includes('phone') || lower.includes('number'))
  ) {
    return {
      kind: 'faq',
      topicId: 'A4',
      reply:
        'Here is how to verify your phone number:\n1. Log in to your GigaMart account.\n2. Navigate to the phone number verification section (Verify Number).\n3. Select your mobile network and enter your phone number.\n4. Follow the verification instructions.\n5. Wait for confirmation.\n\nIs there anything else I can help you with?',
    };
  }

  // B9: How long does a deposit take
  if (
    (lower.includes('how long') || lower.includes('time')) &&
    lower.includes('deposit')
  ) {
    return {
      kind: 'faq',
      topicId: 'B9',
      reply:
        'Successful payments should reflect according to the payment confirmation process. If your payment remains uncredited after confirmation, please contact support with your transaction reference.\n\nIs there anything else I can help you with?',
    };
  }

  // B6: Payment methods
  if (
    lower.includes('payment method') ||
    lower.includes('which payment') ||
    lower.includes('how can i pay') ||
    lower.includes('accept')
  ) {
    return {
      kind: 'faq',
      topicId: 'B6',
      reply:
        'GigaMart displays the payment methods currently available on its checkout page (such as Mobile Money and Card via Paystack, plus your Wallet Balance). Simply follow the instructions provided during checkout.\n\nIs there anything else I can help you with?',
    };
  }

  // B5: Deposit money
  if (
    lower.includes('deposit') ||
    lower.includes('top up') ||
    lower.includes('topup') ||
    lower.includes('add money') ||
    lower.includes('fund') ||
    lower.includes('load wallet')
  ) {
    return {
      kind: 'faq',
      topicId: 'B5',
      reply:
        'You can easily deposit funds into your GigaMart account!\n1. Log in to your GigaMart account.\n2. Navigate to your Wallet or Deposit section.\n3. Select Deposit Funds (Deposit Now).\n4. Enter the amount you wish to deposit.\n5. Select your available payment method.\n6. Complete the payment instructions.\n7. Return to GigaMart and check your wallet balance.\n\nYour balance should update after successful payment confirmation. Is there anything else I can help you with?',
    };
  }

  // C11: Available networks
  if (
    lower.includes('which network') ||
    lower.includes('available network') ||
    lower.includes('networks are available') ||
    lower.includes('networks do you')
  ) {
    return {
      kind: 'faq',
      topicId: 'C11',
      reply:
        'GigaMart offers bundles for MTN, AirtelTigo (ATigo), and Telecel. Check the Buy Data section on your Dashboard for the networks and bundles currently available.\n\nIs there anything else I can help you with?',
    };
  }

  // C16: Out of stock
  if (
    lower.includes('out of stock') ||
    lower.includes('unavailable') ||
    lower.includes('stock')
  ) {
    return {
      kind: 'faq',
      topicId: 'C16',
      reply:
        'Some bundles may temporarily become unavailable due to supplier stock limitations or network maintenance. Please check again later for availability.\n\nIs there anything else I can help you with?',
    };
  }

  // C12: Check order status / track order
  if (
    lower.includes('order status') ||
    lower.includes('track') ||
    lower.includes('where is my') ||
    lower.includes('check my order') ||
    lower.includes('transaction history')
  ) {
    return {
      kind: 'faq',
      topicId: 'C12',
      reply:
        'To check your order status:\n1. Log in to GigaMart.\n2. Open your dashboard.\n3. Navigate to Orders or Transaction History.\n4. Select the relevant transaction.\n5. Check its current status.\n\nIs there anything else I can help you with?',
    };
  }

  // C10: Purchase data / prices
  if (
    lower.includes('purchase data') ||
    lower.includes('buy data') ||
    lower.includes('buy bundle') ||
    lower.includes('how to buy') ||
    lower.includes('how do i buy') ||
    lower.includes('how to order') ||
    lower.includes('price') ||
    lower.includes('how much') ||
    lower.includes('bundles')
  ) {
    return {
      kind: 'faq',
      topicId: 'C10',
      reply:
        'Here is how to purchase data on GigaMart:\n1. Log in to your GigaMart account.\n2. Navigate to Buy Data (MTN, ATigo, or Telecel).\n3. Select your preferred mobile network.\n4. Choose your preferred data bundle.\n5. Enter the recipient’s phone number.\n6. Confirm that the phone number is correct.\n7. Proceed with payment.\n8. Complete your order.\n\nYou can check your order status in your transaction history. Is there anything else I can help you with?',
    };
  }

  // E23: Check wallet balance
  if (
    lower.includes('wallet balance') ||
    lower.includes('check balance') ||
    lower.includes('my balance') ||
    lower === 'balance'
  ) {
    const balanceNote =
      typeof walletBalance === 'number' && Number.isFinite(walletBalance)
        ? `Your current wallet balance displayed on your account is GHS ${walletBalance.toFixed(2)}.\n\n`
        : '';
    return {
      kind: 'faq',
      topicId: 'E23',
      reply: `${balanceNote}You can always log in and navigate to your Dashboard or Wallet section to view your available balance.\n\nIs there anything else I can help you with?`,
    };
  }

  // E24: Refunds (never promise without admin approval)
  if (lower.includes('refund') || lower.includes('money back') || lower.includes('reverse')) {
    return {
      kind: 'faq',
      topicId: 'E24',
      reply:
        'Refund requests are reviewed by our administrator according to the transaction status and GigaMart’s refund policy. Please contact support with your transaction reference so our team can review your request.\n\nWould you like help with anything else, or would you like to speak with an agent?',
    };
  }

  // E25: Payment security / safety
  if (
    lower.includes('safe') ||
    lower.includes('secure') ||
    lower.includes('security') ||
    lower.includes('otp') ||
    lower.includes('pin') ||
    lower.includes('card info')
  ) {
    return {
      kind: 'faq',
      topicId: 'E25',
      reply:
        'Payments are processed securely through the payment provider presented at checkout. Never share your card PIN, OTP, password, or other confidential security information with anyone claiming to be GigaMart support.\n\nIs there anything else I can help you with?',
    };
  }

  // E22: 24/7 availability
  if (lower.includes('24/7') || lower.includes('hours') || lower.includes('open')) {
    return {
      kind: 'faq',
      topicId: 'E22',
      reply:
        'You can access GigaMart and use automated support 24/7 at any time. Human support availability depends on our support team’s working hours (Mon - Sun: 8AM - 9PM GMT).\n\nIs there anything else I can help you with?',
    };
  }

  // E21: Contact GigaMart
  if (lower.includes('contact') || lower.includes('email') || lower.includes('reach')) {
    return {
      kind: 'faq',
      topicId: 'E21',
      reply: `You can contact our support team right here in Live Chat or via our official support email (${SUPPORT_EMAIL}).\n\nIs there anything else I can help you with?`,
    };
  }

  // General fallback if unresolved or unrecognized -> Level 3 escalation
  return {
    kind: 'escalate',
    reply: LEVEL3_ESCALATION_TEXT,
  };
}
