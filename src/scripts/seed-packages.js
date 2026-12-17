/**
 * Seed script - inserts the demo packages into MongoDB.
 * Safe to re-run: it updates existing packages (matched by slug)
 * instead of creating duplicates.
 *
 * Run with:  npm run seed
 */
require("dotenv").config();

const mongoose = require("mongoose");
const Package = require("../models/package.model");

const packages = [
  {
    slug: "royal-wedding-feast",
    name: "Royal Wedding Feast",
    tagline: "A five-course celebration your guests will never forget",
    category: "wedding",
    pricePerPerson: 85,
    minGuests: 50,
    maxGuests: 500,
    servingTime: "4 hours service",
    rating: 4.9,
    reviewCount: 128,
    featured: true,
    popular: true,
    image: "/images/package-wedding.jpg",
    description:
      "Our signature wedding menu pairs fine-dining plating with warm, generous hospitality. A dedicated coordinator plans every course with you - from the canapé reception to the late-night dessert bar - so your only job is to enjoy the day.",
    highlights: [
      "Personal menu tasting before the event",
      "Elegant plated service with uniformed staff",
      "Customizable for dietary needs & cultural traditions",
    ],
    includes: [
      "Welcome canapés & beverages",
      "Three-course plated dinner",
      "Wedding cake & dessert table",
      "Table setting, linens & glassware",
      "On-site chef and service team",
    ],
    menu: [
      { section: "Reception", items: ["Smoked salmon blinis", "Burrata & heirloom tomato skewers", "Spiced lamb meatballs"] },
      { section: "Main Course", items: ["Herb-crusted tenderloin", "Saffron risotto (v)", "Pan-seared sea bass"] },
      { section: "Dessert", items: ["Vanilla bean wedding cake", "Macaron tower", "Dark chocolate truffles"] },
    ],
  },
  {
    slug: "corporate-lunch-pro",
    name: "Corporate Lunch Pro",
    tagline: "Punctual, polished lunches that keep meetings on track",
    category: "corporate",
    pricePerPerson: 35,
    minGuests: 10,
    maxGuests: 300,
    servingTime: "Delivered & set in 30 min",
    rating: 4.8,
    reviewCount: 214,
    featured: true,
    popular: true,
    image: "/images/package-corporate.jpg",
    description:
      "Built for busy teams: individually packaged gourmet lunches and buffet options that arrive hot, on time, and ready to serve. Invoicing for companies and allergen labels on every item.",
    highlights: [
      "On-time delivery guarantee",
      "Individual allergen-labelled packaging",
      "Monthly invoicing for companies",
    ],
    includes: [
      "Choice of buffet or boxed lunch",
      "Hot & cold options",
      "Filter water, tea and coffee",
      "Compostable service ware",
      "Setup and cleanup",
    ],
    menu: [
      { section: "Buffet", items: ["Grilled chicken grain bowl", "Roasted vegetable pasta", "Garden salad with citrus vinaigrette"] },
      { section: "Boxed", items: ["Club sandwich & crisps", "Halloumi wrap & fruit", "Superfood salad box"] },
      { section: "Sides & Drinks", items: ["Freshly baked bread rolls", "Seasonal fruit platter", "Infused water & coffee"] },
    ],
  },
  {
    slug: "birthday-bash-buffet",
    name: "Birthday Bash Buffet",
    tagline: "A playful spread that turns any party into an event",
    category: "birthday",
    pricePerPerson: 45,
    minGuests: 20,
    maxGuests: 150,
    servingTime: "3 hours service",
    rating: 4.9,
    reviewCount: 96,
    featured: true,
    popular: false,
    image: "/images/package-birthday.jpg",
    description:
      "Colourful, crowd-pleasing food for milestone birthdays - from kid-friendly favourites to grown-up grazing boards, finished with a dessert table that photographs beautifully.",
    highlights: [
      "Theme-matched styling options",
      "Kids' menu available",
      "Dessert table with candles & setup",
    ],
    includes: [
      "Grazing table on arrival",
      "Hot buffet with two mains",
      "Birthday dessert table",
      "Soft drinks & juice bar",
      "Service staff for 3 hours",
    ],
    menu: [
      { section: "Grazing", items: ["Cheese & charcuterie board", "Hummus & crudités", "Mini quiches"] },
      { section: "Hot Buffet", items: ["Slider trio", "Mac & cheese bites", "Crispy chicken wings"] },
      { section: "Dessert", items: ["Vanilla birthday cake", "Cupcake wall", "Ice cream sundae bar"] },
    ],
  },
  {
    slug: "elegant-boxed-meals",
    name: "Elegant Boxed Meals",
    tagline: "Restaurant-quality meals, individually packed",
    category: "boxed-meals",
    pricePerPerson: 22,
    minGuests: 10,
    maxGuests: 1000,
    servingTime: "Delivery only",
    rating: 4.7,
    reviewCount: 187,
    featured: false,
    popular: true,
    image: "/images/package-boxed.jpg",
    description:
      "Perfect for conferences, launches and workshops. Each box is packed the morning of your event with a balanced, beautifully presented meal - vegetarian, vegan and gluten-free options always available.",
    highlights: [
      "Breakfast, lunch or snack boxes",
      "Dietary options in every order",
      "Scales to 1,000+ guests",
    ],
    includes: [
      "Main + side + snack in every box",
      "Cutlery, napkin & wet wipe",
      "Allergen label per box",
      "Delivered at your chosen time",
    ],
    menu: [
      { section: "Mains", items: ["Herb chicken & rice", "Roasted veggie couscous (vg)", "Poke-style salmon box"] },
      { section: "Sides", items: ["Kale caesar salad", "Sweet potato wedges"] },
      { section: "Snack", items: ["Oat & berry bar", "Seasonal fruit cup"] },
    ],
  },
  {
    slug: "dessert-drinks-soiree",
    name: "Dessert & Drinks Soirée",
    tagline: "An elegant sweet table with signature mocktails",
    category: "dessert",
    pricePerPerson: 28,
    minGuests: 15,
    maxGuests: 200,
    servingTime: "2 hours service",
    rating: 4.8,
    reviewCount: 74,
    featured: false,
    popular: false,
    image: "/images/package-dessert.jpg",
    description:
      "A styled dessert lounge for launches, anniversaries and showers: patisserie-grade sweets, a signature drink station and a stylist who makes the table the centrepiece of the room.",
    highlights: [
      "Signature mocktail & drink station",
      "Styled dessert table",
      "Vegan & sugar-free options",
    ],
    includes: [
      "Six dessert varieties",
      "Live dessert station attendant",
      "Two signature drinks",
      "Table styling & props",
    ],
    menu: [
      { section: "Sweets", items: ["Ombre cupcakes", "French macarons", "Cake pops"] },
      { section: "Dessert Bar", items: ["Berry trifle cups", "Chocolate fondue with fruit"] },
      { section: "Drinks", items: ["Rose lemonade", "Passionfruit spritz", "Espresso bar"] },
    ],
  },
  {
    slug: "cultural-traditional-feast",
    name: "Cultural Traditional Feast",
    tagline: "Authentic family-style menus for meaningful celebrations",
    category: "cultural",
    pricePerPerson: 55,
    minGuests: 30,
    maxGuests: 400,
    servingTime: "4 hours service",
    rating: 4.9,
    reviewCount: 63,
    featured: false,
    popular: true,
    image: "/images/package-cultural.jpg",
    description:
      "From engagement ceremonies to religious celebrations, our chefs cook the traditional dishes you grew up with - authentic recipes, halal-certified ingredients, and respectful service formats.",
    highlights: [
      "Authentic recipes from regional chefs",
      "Halal-certified kitchen",
      "Traditional serving styles available",
    ],
    includes: [
      "Welcome drinks & appetizers",
      "Three-course family-style feast",
      "Traditional breads & rice",
      "Dessert & tea service",
      "Full service crew",
    ],
    menu: [
      { section: "Starters", items: ["Spiced samosas", "Chicken tikka skewers", "Stuffed grape leaves"] },
      { section: "Feast", items: ["Slow-cooked biryani", "Braised lamb curry", "Seasonal vegetable korma"] },
      { section: "Finish", items: ["Rose milk pudding", "Baklava platter", "Masala chai"] },
    ],
  },
];

const seed = async () => {
  const dbUri = process.env.DB_URI;
  if (!dbUri) {
    console.error("DB_URI is missing - add it to caterly-server/.env");
    process.exit(1);
  }

  await mongoose.connect(dbUri);
  console.log("Connected to MongoDB");

  let created = 0;
  let updated = 0;

  for (const pkg of packages) {
    const result = await Package.updateOne({ slug: pkg.slug }, { $set: pkg }, { upsert: true });
    if (result.upsertedCount > 0) created += 1;
    else updated += 1;
  }

  console.log(`Packages seeded: ${created} created, ${updated} updated`);
  await mongoose.disconnect();
};

seed().catch((error) => {
  console.error("Seed failed:", error.message);
  process.exit(1);
});
