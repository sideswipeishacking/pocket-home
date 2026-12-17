# Pocket Home test kit

Pictures for trying the app away from home. Show them on a second screen (laptop, tablet, another
phone) or print them, then point the phone at them. Everything here is made up and marked as demo:
the shop "Pixel Markt", the brand "Pixelhof" and their prices don't exist.

The demo account already holds 15 Pixelhof products, a week of meals, two demo receipts and a
shopping list.

| File                                                  | What to try                                                                                                                                                                                                                                                                                              |
| ----------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `barcodes.png`                                        | **Food › Use & scan**: scan the four "already in the demo home" codes (oats, milk, spaghetti, yoghurt), tap an amount, watch stock and nutrition change. The three real codes (Nutella, Coca-Cola, Barilla pesto) aren't in the demo home: the app finds them in Open Food Facts and offers to add them. |
| `chickpeas-front-demo.png`, `chickpeas-back-demo.png` | **Add a product › Photos**: the chickpeas aren't known anywhere. Photograph the front, then the back. The new app version reads name, brand, size, nutrition, ingredients and the barcode on the phone; you check the result once.                                                                       |
| `receipt-demo.png`, `receipt-demo-photo.jpg`          | **Shop › Scan a receipt**: photograph the receipt. The lines are read on the phone and matched to the demo products by their receipt names (KICHERERBSEN matches once you've added the chickpeas).                                                                                                       |

Photo reading needs the new app build (the reader is part of the app, not the instant update). On
the instant update the barcode scanner, Use & scan, meals and nutrition all work; for photos it
asks you to type the details.

Made by `scripts/demo/make_images.py`; the account is filled by `scripts/demo/seed-demo.mjs`.
