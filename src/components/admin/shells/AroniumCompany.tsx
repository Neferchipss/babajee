"use client";

import "./aronium-screens-b.css";

// My company in the Aronium-style design: the shop's settings, one topic at a
// time (business details, payments and bank, delivery and couriers, GST,
// orders and returns, low stock, the till, data export), the same page and
// the same steps as the Legacy design, in this design's clothes. Aronium's
// own My company tabs (a second Company data form, Void reasons, My logo,
// Reset database) did nothing Babajee keeps, so they're gone: the menu's
// My company › Shipping opens the delivery topic straight away. The admin's
// look is Admin theme, in the menu.
export default function AroniumCompany({ shopPage }: { shopPage: React.ReactNode }) {
  return <div className="ars-shoppage">{shopPage}</div>;
}
