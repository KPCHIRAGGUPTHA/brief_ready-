/**
 * Sample requests. `reply` is a sample client answer for the reply loop and
 * `later` a sample later message for the scope check, so both Round 3
 * features can be tried in a couple of clicks. The buttons only fill the box.
 */
export const SAMPLES: { label: string; text: string; reply?: string; later?: string }[] = [
  {
    label: "One-liner",
    text: "Build a modern website quickly",
    reply: "We need 5 pages: Home, Services, About, Blog and Contact. Please launch it by 30 January, built on WordPress.",
  },
  {
    label: "Bakery website (chat)",
    text: `Hi! I run a small bakery and need a website for it. Something clean and modern, like the Starbucks site. It should have a home page, our menu with prices, an about us page and a contact page with Google Maps.

Customers should be able to place cake orders online and pay by UPI. I'll send you photos of our cakes, but I don't have any text written yet. We want to launch by 15 January, ideally sooner, so ASAP please. Budget is around ₹25,000.

Can you also make it easy for me to update the menu myself, plus a gallery, reviews etc.?`,
    reply: "Thanks! The launch date is 15 January. Please build it on WordPress. Two rounds of revisions is fine.",
    later:
      "Hi! Can you also add a blog where I can post new cakes? Also we now need the site by 5 January instead. The contact page should show Google Maps directions. Hosting: please set it up on Hostinger.",
  },
  {
    label: "Fitness app MVP (email)",
    text: `Subject: Fitness app MVP

Hello,

We're a two-person startup building a fitness coaching app. We need an MVP for Android and iOS where coaches can create workout plans and clients can log their workouts and chat with their coach. We'd like it built in Flutter with Firebase.

Login with Google and email is a must; payments and video calls can come later. The design should be sleek and intuitive — our designer will share Figma screens next week.

We have about $4,000 for this phase and would like a working beta in 8 weeks, with 2 rounds of revisions included. The app should be scalable, fast and secure. Hosting: we will use our own Firebase account.

Thanks,
The team`,
    reply:
      "Thanks for the questions. We will write all the app text ourselves. The beta is done when it is live on TestFlight and Google Play internal testing.",
    later:
      "Quick update: could you also add Apple Pay so clients can pay coaches inside the app? And we'd now like the beta in 6 weeks instead of 8. Login with Google and email stays as planned.",
  },
];
