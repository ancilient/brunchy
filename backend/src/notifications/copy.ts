/** All notification copy from Brunchy Notifications Copy and Build Spec (Dec 6, 2026). */

export type NotificationAudience = 'student' | 'vendor' | 'manager';

export type NotificationChannel = 'orders' | 'offers' | 'vendor_orders';

export interface CopyVariant {
  title: string;
  body: string;
}

export interface EventCopy {
  key: string;
  audience: NotificationAudience;
  channel: NotificationChannel;
  /** order.* | vendor.* | admin.* are always-on; promo.* is marketing */
  kind: 'order' | 'vendor' | 'admin' | 'promo';
  deepLink: 'order' | 'menu' | 'bill' | 'stock' | 'admin';
  variants: CopyVariant[];
}

export const NOTIFICATION_COPY: EventCopy[] = [
  // --- Student order updates ---
  {
    // Sent once per order right after payment, so the student knows it went through.
    key: 'order.placed',
    audience: 'student',
    channel: 'orders',
    kind: 'order',
    deepLink: 'order',
    variants: [
      { title: 'Order placed ✅', body: "{stall} has your order. We'll tell you when it's accepted." },
      { title: "Got it! You're in the queue 🧾", body: "Your {item} order is on its way to {stall}. We'll ping you when it's accepted." },
    ],
  },
  {
    // Sent per bill when the stall accepts. Never put the pickup code here: alerts show on the
    // lock screen, where anyone could read it and collect the food.
    key: 'order.accepted',
    audience: 'student',
    channel: 'orders',
    kind: 'order',
    deepLink: 'order',
    variants: [
      { title: '{stall} accepted your order 🍳', body: "Your pickup code is in the app. We'll tell you when it's ready." },
      { title: 'Cooking started 👨‍🍳', body: "{stall} is making your {item}. We'll ping you when it's ready." },
    ],
  },
  {
    key: 'order.ready',
    audience: 'student',
    channel: 'orders',
    kind: 'order',
    deepLink: 'order',
    variants: [
      { title: 'Knock knock 🚪', body: "Who's there? Your {item}. Come get it while it's hot." },
      { title: "It's ready. It's hot. It's yours. 🔥", body: 'Your order is waiting at {stall}.' },
      { title: 'Plot twist: your food is ready 🎬', body: 'Head to {stall} and claim your main character moment.' },
      { title: 'Your {item} called. It misses you 📞', body: 'Ready and waiting at {stall}.' },
    ],
  },
  {
    key: 'order.almost_ready',
    audience: 'student',
    channel: 'orders',
    kind: 'order',
    deepLink: 'order',
    variants: [
      { title: 'Start walking 🚶', body: 'Your food will be ready by the time you reach {stall}.' },
      { title: '2 minutes to happiness ⏳', body: 'Your order is almost done. Pack up those notes.' },
    ],
  },
  {
    key: 'order.not_collected_1',
    audience: 'student',
    channel: 'orders',
    kind: 'order',
    deepLink: 'order',
    variants: [
      { title: 'Are you ghosting your food? 👻', body: "It's been 15 minutes. Your {item} deserves better." },
      { title: 'Your food is getting cold feet 🥶', body: 'Literally. Please collect it from {stall} soon.' },
    ],
  },
  {
    key: 'order.not_collected_2',
    audience: 'student',
    channel: 'orders',
    kind: 'order',
    deepLink: 'order',
    variants: [
      { title: 'This is your food speaking 🎤', body: "I've been waiting at {stall}. Come get me." },
      { title: 'Last call for your {item} 📢', body: "It's still at {stall}, but not for long." },
    ],
  },
  {
    key: 'order.partly_ready',
    audience: 'student',
    channel: 'orders',
    kind: 'order',
    deepLink: 'order',
    variants: [{ title: '{ready_count}/{total_count} ready ✌', body: 'Your {ready_items} are ready. {pending_item} is still being made.' }],
  },
  {
    key: 'order.item_unavailable',
    audience: 'student',
    channel: 'orders',
    kind: 'order',
    deepLink: 'order',
    variants: [
      { title: 'Bad news, good news 🫠', body: '{item} sold out. Your refund of ₹{amount} has already started.' },
      { title: 'We owe you one 🙏', body: '{item} ran out, but your ₹{amount} is on its way back.' },
    ],
  },
  {
    key: 'order.refund_done',
    audience: 'student',
    channel: 'orders',
    kind: 'order',
    deepLink: 'order',
    variants: [
      { title: "Money's back, honey 💸", body: '₹{amount} refunded to your account.' },
      { title: 'Refund landed 💰', body: '₹{amount} is back with you. Hungry for something else?' },
    ],
  },
  {
    key: 'order.payment_pending',
    audience: 'student',
    channel: 'orders',
    kind: 'order',
    deepLink: 'order',
    variants: [
      { title: 'Commitment issues? 💔', body: 'Your cart is waiting. Complete payment in the next 5 minutes.' },
      { title: 'So close, yet so unpaid 🥲', body: 'Finish checkout and your food is on its way.' },
    ],
  },
  {
    key: 'order.stall_closing',
    audience: 'student',
    channel: 'orders',
    kind: 'order',
    deepLink: 'menu',
    variants: [{ title: '{stall} is closing early today 😢', body: 'Last orders before {close_time}.' }],
  },
  {
    key: 'order.feedback',
    audience: 'student',
    channel: 'orders',
    kind: 'order',
    deepLink: 'order',
    variants: [
      { title: 'Rate your {item} 😋', body: 'Was it a 10/10 or a learning experience?' },
      { title: 'How was the food? ⭐', body: 'Tap to rate your {item} from {stall}.' },
    ],
  },
  // --- Student promos ---
  {
    key: 'promo.pre_break',
    audience: 'student',
    channel: 'offers',
    kind: 'promo',
    deepLink: 'menu',
    variants: [
      { title: 'Lunch break loading… 🍱', body: 'Order now, skip the queue, eat in peace.' },
      { title: 'Queues are so last semester 😎', body: 'Order ahead and walk straight to the counter.' },
      { title: 'Your stomach has entered the chat 💬', body: 'Break starts in 15. You know what to do.' },
      { title: 'Hungry? Same 🤤', body: 'Pre-order now, pick up at {pickup_time}.' },
    ],
  },
  {
    key: 'promo.reorder',
    audience: 'student',
    channel: 'offers',
    kind: 'promo',
    deepLink: 'menu',
    variants: [
      { title: 'The usual? ☕', body: 'Your {item} is one tap away.' },
      { title: 'Some things never change 💛', body: 'Like your love for that {item}. Reorder now?' },
    ],
  },
  {
    key: 'promo.back_in_stock',
    audience: 'student',
    channel: 'offers',
    kind: 'promo',
    deepLink: 'menu',
    variants: [{ title: '{item} is BACK. Act normal 🚨', body: "It's in stock again at {stall}." }],
  },
  {
    key: 'promo.rush',
    audience: 'student',
    channel: 'offers',
    kind: 'promo',
    deepLink: 'menu',
    variants: [{ title: 'The canteen is packed 🫠', body: 'Expect a {wait_min}-min wait. Order now to beat the crowd.' }],
  },
  {
    key: 'promo.new_item',
    audience: 'student',
    channel: 'offers',
    kind: 'promo',
    deepLink: 'menu',
    variants: [{ title: 'New on the menu. Be the first 👀', body: '{item} just landed at {stall}.' }],
  },
  {
    key: 'promo.offer',
    audience: 'student',
    channel: 'offers',
    kind: 'promo',
    deepLink: 'menu',
    variants: [{ title: "Afternoon slump? We've got chai 😴", body: '₹{discount} off on {combo}, {offer_time} only.' }],
  },
  {
    key: 'promo.rain',
    audience: 'student',
    channel: 'offers',
    kind: 'promo',
    deepLink: 'menu',
    variants: [{ title: 'Rain + bajji = a love story 🌧', body: 'Hot bajjis are ready at {stall}. Grab yours.' }],
  },
  {
    key: 'promo.monday',
    audience: 'student',
    channel: 'offers',
    kind: 'promo',
    deepLink: 'menu',
    variants: [{ title: 'Monday called. We sent coffee ☕', body: 'Filter coffee, now serving.' }],
  },
  {
    key: 'promo.friday',
    audience: 'student',
    channel: 'offers',
    kind: 'promo',
    deepLink: 'menu',
    variants: [{ title: 'Diet starts Monday. Today is Friday 🎉', body: 'Treat yourself.' }],
  },
  {
    key: 'promo.exam',
    audience: 'student',
    channel: 'offers',
    kind: 'promo',
    deepLink: 'menu',
    variants: [{ title: 'Studying hard? Snack harder 📚', body: 'Night stalls are open till {close_time}.' }],
  },
  {
    key: 'promo.streak',
    audience: 'student',
    channel: 'offers',
    kind: 'promo',
    deepLink: 'menu',
    variants: [{ title: "You're officially a regular 👑", body: '5 orders this week! Your next chai is on us.' }],
  },
  {
    key: 'promo.festival',
    audience: 'student',
    channel: 'offers',
    kind: 'promo',
    deepLink: 'menu',
    variants: [
      { title: 'Sweet start to Pongal 🌾', body: 'Sakkarai pongal special, today only.' },
      { title: 'Fest day fuel ⚡', body: 'Order between events, pick up in minutes.' },
    ],
  },
  // --- Vendor ---
  {
    key: 'vendor.new_order',
    audience: 'vendor',
    channel: 'vendor_orders',
    kind: 'vendor',
    deepLink: 'bill',
    variants: [
      { title: 'New order! 🔔', body: '#{bill_no}: {qty} {item}. Tap to review.' },
      { title: 'Incoming! 🔔', body: '#{bill_no}: {items_summary}. Tap to review.' },
    ],
  },
  {
    key: 'vendor.order_waiting',
    audience: 'vendor',
    channel: 'vendor_orders',
    kind: 'vendor',
    deepLink: 'bill',
    variants: [{ title: 'Order #{bill_no} is waiting ⏰', body: '{wait_min} minutes and counting. Please accept or reject.' }],
  },
  {
    key: 'vendor.uncollected_pileup',
    audience: 'vendor',
    channel: 'vendor_orders',
    kind: 'vendor',
    deepLink: 'bill',
    variants: [{ title: 'Food piling up at the counter 🥡', body: '{count} orders ready for 15+ min and not collected.' }],
  },
  {
    key: 'vendor.code_attempts',
    audience: 'vendor',
    channel: 'vendor_orders',
    kind: 'vendor',
    deepLink: 'bill',
    variants: [{ title: 'Check this pickup 🔍', body: 'Wrong code entered 3 times on #{bill_no}. Verify the student in person.' }],
  },
  {
    key: 'vendor.low_stock',
    audience: 'vendor',
    channel: 'vendor_orders',
    kind: 'vendor',
    deepLink: 'stock',
    variants: [{ title: 'Running low: {item} ({stock} left) 📉', body: 'Update stock to avoid cancellations.' }],
  },
  {
    key: 'vendor.sold_out',
    audience: 'vendor',
    channel: 'vendor_orders',
    kind: 'vendor',
    deepLink: 'stock',
    variants: [{ title: '{item} is sold out 🚫', body: "It's hidden from students. Add stock to bring it back." }],
  },
  {
    key: 'vendor.rush_coming',
    audience: 'vendor',
    channel: 'vendor_orders',
    kind: 'vendor',
    deepLink: 'bill',
    variants: [{ title: 'Rush hour in 10 🏃', body: '{count} orders came in at this time yesterday. Get ready.' }],
  },
  {
    key: 'vendor.menu_approved',
    audience: 'vendor',
    channel: 'vendor_orders',
    kind: 'vendor',
    deepLink: 'menu',
    variants: [{ title: 'Menu update approved ✅', body: '{item} is now live for students.' }],
  },
  {
    key: 'vendor.menu_rejected',
    audience: 'vendor',
    channel: 'vendor_orders',
    kind: 'vendor',
    deepLink: 'menu',
    variants: [{ title: 'Menu update needs a fix ✏', body: "{item} wasn't approved. Reason: {reason}." }],
  },
  {
    key: 'vendor.daily_summary',
    audience: 'vendor',
    channel: 'vendor_orders',
    kind: 'vendor',
    deepLink: 'bill',
    variants: [
      { title: 'What a day! 💪', body: '{orders} orders, ₹{earnings} earned. Top item: {top_item}.' },
      { title: "That's a wrap 🎬", body: '{orders} orders today, ₹{earnings} earned. See you tomorrow.' },
    ],
  },
  {
    key: 'vendor.payout_sent',
    audience: 'vendor',
    channel: 'vendor_orders',
    kind: 'vendor',
    deepLink: 'bill',
    variants: [{ title: 'Payout sent 🏦', body: '₹{amount} for {period} is in your bank.' }],
  },
  // --- Admin / manager ---
  {
    key: 'admin.bill_stuck',
    audience: 'manager',
    channel: 'orders',
    kind: 'admin',
    deepLink: 'admin',
    variants: [{ title: '{stall} has a stuck order ⏰', body: 'An order has waited {wait_min} min to be accepted.' }],
  },
  {
    key: 'admin.stall_paused',
    audience: 'manager',
    channel: 'orders',
    kind: 'admin',
    deepLink: 'admin',
    variants: [{ title: '{stall} is still paused ⏸', body: 'Paused for {paused_min} min. Check in with the stall.' }],
  },
  {
    key: 'admin.reject_spike',
    audience: 'manager',
    channel: 'orders',
    kind: 'admin',
    deepLink: 'admin',
    variants: [{ title: 'Rejections piling up at {stall} ⚠', body: '{count} orders rejected in the last 30 min.' }],
  },
  {
    key: 'admin.payment_issue',
    audience: 'manager',
    channel: 'orders',
    kind: 'admin',
    deepLink: 'admin',
    variants: [{ title: 'Payment issue spotted 💳', body: '{count} payments need a look in the money section.' }],
  },
  {
    key: 'admin.morning_summary',
    audience: 'manager',
    channel: 'orders',
    kind: 'admin',
    deepLink: 'admin',
    variants: [{ title: 'Good morning! Yesterday at a glance ☀', body: '{orders} orders, ₹{revenue}. Busiest: {top_stall}.' }],
  },
];

export const copyByKey = new Map(NOTIFICATION_COPY.map((e) => [e.key, e]));