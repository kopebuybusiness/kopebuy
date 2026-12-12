KOPEBUY — SETUP GUIDE
====================
This is the refreshed KopeBuy marketplace source package. It includes:
- Responsive marketplace homepage and category browsing
- Clear split-panel Log in / Sign up experience
- Firebase email/password authentication, persistent sessions, logout and password reset
- Seller registration form that collects seller identity, email, phone/WhatsApp, seller type, category, region, district, sub-county or refugee settlement, optional village/local area and shop description
- Seller membership payment deferred until later; membership is UGX 54,000 for six months
- Seller Studio and product creation before membership payment is submitted
- Cloudinary product image upload (cloud brxkxr4g, unsigned preset ml_default)
- Public product listings appear on the marketplace immediately after upload
- Seller contact links (call and WhatsApp)
- Owner review console at /admin.html with a dedicated premium dark dashboard theme
- premium.css visual layer for the marketplace and admin pages, including lightweight background effects and reduced-motion support
- Netlify Functions for admin review and KopeBuy Seller ID login lookup

IMPORTANT
---------
This is source code, not a live deployment. The live website will work only after Firebase and Netlify are configured and tested. Do not accept real customer payments until the payment and security flows have been tested.

1) FIREBASE AUTHENTICATION
--------------------------
1. Open https://console.firebase.google.com/ and select project kopebuy-3b6b5.
2. Build > Authentication > Get started.
3. Enable Email/Password and save.
4. Authentication > Settings > Authorized domains: add your final Netlify domain after deployment.

2) FIRESTORE DATABASE + RULES
-----------------------------
1. Build > Firestore Database > Create database.
2. Choose Production mode and a supported location reasonably close to Uganda (for example europe-west).
3. Open the Rules tab.
4. Open the included firestore.rules file in a text editor.
5. Replace SET_OWNER_EMAIL_IN_RULES with the exact owner email you will use for Firebase Authentication. Keep the quotes around the email.
6. Publish the rules. Do not use open test rules.

3) CREATE THE OWNER LOGIN
-------------------------
1. In Firebase Authentication, add the owner email and a strong password (or use the site's /admin.html login after the owner account exists).
2. Use the same exact email for Netlify's OWNER_EMAIL environment variable and in firestore.rules.
3. Never share the password or private credentials in chat.

4) NETLIFY DEPLOYMENT (FUNCTIONS REQUIRED)
------------------------------------------
The Netlify Functions are required for owner approvals and seller Login ID lookup. A drag-and-drop upload of only index.html will not deploy them.
1. Extract this ZIP.
2. Put the complete KopeBuy folder contents in a GitHub repository (keep functions/, netlify.toml, package.json and all website files together).
3. In Netlify choose Add new project > Import an existing project and connect that repository.
4. Build settings: publish directory = . ; functions directory = functions. The included netlify.toml sets these values.
5. Netlify Site configuration > Environment variables: add OWNER_EMAIL with your owner email.
6. Add FIREBASE_SERVICE_ACCOUNT_JSON containing the full Firebase service-account JSON for project kopebuy-3b6b5. This is a highly sensitive private credential. Keep it only in Netlify environment variables; never put it in the website files, GitHub, or chat. Ask an appropriately trusted adult to help handle it. If exposed, revoke it immediately in Google Cloud IAM.
7. Redeploy the site after setting environment variables.

5) CLOUDINARY
--------------
The site uses cloud name brxkxr4g and upload preset ml_default. In Cloudinary ensure ml_default is an unsigned upload preset and restrict file types, file size and upload folder. Unsigned presets are public; do not expose an API secret in the website.

6) SELLER JOURNEY
-----------------
1. Seller chooses Become a seller and completes all profile information.
2. Seller account is created (or an existing account is used after logging in).
3. Membership payment is not required during registration. The seller can open Seller Studio and upload products.
4. Published products appear publicly on KopeBuy and include seller phone/WhatsApp contact when supplied.
5. Seller can submit the MTN MoMo transaction ID later from Membership payment in Seller Studio.
6. Owner independently verifies the payment in the merchant account before approving the application in /admin.html.
7. Backend creates a seller Login ID. The seller can then log in with that ID and their existing password, or continue using email.

7) BEFORE PUBLIC LAUNCH
-----------------------
- Test a new buyer signup, existing buyer login, logout, password reset, seller registration, seller product upload, public product visibility, payment-reference submission, owner login, owner approval and Seller ID login.
- Confirm the official district list and seller ID region-prefix mapping. Current dropdown is a built-in list and should be checked before launch.
- Automatic email notifications, direct MTN payment verification, subscription expiry/renewal automation, product boost/ad billing and full moderation controls are not included as fully operational payment services yet.
- Admin approval requires independent payment verification. Never request or store an MTN PIN.

KOPEBUY CONTACT
---------------
WhatsApp: +256777798581
Email: kopebuy.business@gmail.com
MTN MoMo Pay merchant code: 79073383
