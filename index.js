// Import Dependencies
const express = require("express");
const cors = require("cors");
const { MongoClient, ServerApiVersion, ObjectId } = require("mongodb");
const { status } = require("init");
require("dotenv").config();

// Initialize Express App
const app = express();
const port = process.env.PORT || 3000;

// Middleware
app.use(cors({
  origin:  ["https://deluxe-genie-13a4c3.netlify.app"   , "http://localhost:5173"], 
  credentials: true,
}));
app.use(express.json());
const jwt = require("jsonwebtoken");



// MongoDB URI
const uri = process.env.DB_MONGO_URI;

// Create MongoClient
const client = new MongoClient(uri, {
  serverApi: {
    version: ServerApiVersion.v1,
    strict: true,
    deprecationErrors: true,
  },
});

// JWT Middleware
function verifyJWT(req, res, next) {
  const authHeader = req.headers.authorization;
  if (!authHeader)
    return res.status(401).send({ message: "Unauthorized: No token" });

  const token = authHeader.split(" ")[1];
  jwt.verify(token, process.env.JWT_SECRET , (err, decoded) => {
    if (err) 
      return res.status(403).send({ message: "Forbidden: Invalid token" });
    req.decoded = decoded;
    console.log(req.decoded)
    next();
  });
}
// Role Verification Middleware
function verifyRole(role) {
  return async (req, res, next) => {
    const email = req.decoded?.email;
    if (!email) return res.status(401).send({ message: "Email required" });

    const user = await client
      .db("TourManagement")
      .collection("users")
      .findOne({ userEmail: email });
    if (!user || user.role !== role) {
      return res.status(403).send({ message: "Forbidden: Not authorized" });
    }
    next();
  };
}

// Main Function
async function run() {
  try {
    // Connect to DB and Define Collections
    const db = client.db("TourManagement");
    const usersCollection = db.collection("users");
    const toursCollection = db.collection("tours");
    const tourGuidesCollection = db.collection("tourGuides");
    const bookingsCollection = db.collection("bookings");
    const storiesCollection = db.collection("stories");

      // JWT Token Issue Route
    app.post("/jwt", (req, res) => {
      const user = req.body;
      const token = jwt.sign(user, process.env.JWT_SECRET, { expiresIn: "7d" });
      res.send({ token });
    });

    // ----- USER ROUTES -----

    // Create User with default role 'tourist'
    app.post("/users", async (req, res) => {
      const userEmail = req.body.userEmail;
      const existing = await usersCollection.findOne({ userEmail });
      console.log(userEmail)
      if (existing)
        return res.status(400).send({ message: "email already has an user" });

      const user = { ...req.body, role: "tourist" }; // default role
      const result = await usersCollection.insertOne(user);
      res.status(200).send(result);
    });

    // Get all users (admin only)
    app.get("/users", verifyJWT , verifyRole("admin"), async (req, res) => {
      const result = await usersCollection.find().toArray();
      res.send(result);
    });


// Update user role using email
app.put('/users/role/:email', verifyJWT , verifyRole("admin"),  async (req, res) => {
  try {
    const email = req.params.email;
    const { role } = req.body;

    if (!role || !["admin", "tourist", "guide"].includes(role)) {
      return res.status(400).json({ message: "Invalid role" });
    }

    const result = await usersCollection.updateOne(
      { userEmail: email },
      { $set: { role } }
    );

    res.send(result);
  } catch (err) {
    console.error("Failed to update user role:", err);
    res.status(500).json({ message: "Server error" });
  }
});

    // Get single user by email
app.get("/users/:email", verifyJWT , async (req, res) => {
  const email = req.params.email;
  const query = {userEmail : email}
  const user = await usersCollection.findOne(query);

  if (!user) {
    return res.status(404).json({ message: "User not found" });
  }

  res.send(user);
});



    // Update user role (admin only or guide approval)
    app.put("/users/:id/role", verifyJWT , verifyRole("admin"),  async (req, res) => {
      const id = req.params.id;
      const { role } = req.body;
      if (!ObjectId.isValid(id))
        return res.status(400).send({ message: "Invalid user ID" });

      const result = await usersCollection.updateOne(
        { _id: new ObjectId(id) },
        { $set: { role } }
      );
      if (result.modifiedCount === 0)
        return res
          .status(404)
          .send({ message: "User not found or role not updated" });

      res.send({ message: "User role updated successfully" });
    });

    // Make admin by email (optional endpoint)
    app.patch("/make-admin/:email", verifyJWT , verifyRole("admin"),  async (req, res) => {
      const email = req.params.email;
      const result = await usersCollection.updateOne(
        { userEmail: email },
        { $set: { role: "admin" } }
      );
      res.send({ message: "User promoted to admin", result });
    });

    // New: Update user profile (except email & role)
    app.put("/users/:id", verifyJWT ,  async (req, res) => {
      const id = req.params.id;
      const updateFields = req.body;

      // Email এবং Role update করা যাবে না
      delete updateFields.userEmail;
      delete updateFields.email;
      delete updateFields.role;

      if (!ObjectId.isValid(id)) {
        return res.status(400).send({ message: "Invalid user ID" });
      }

      try {
        const result = await usersCollection.updateOne(
          { _id: new ObjectId(id) },
          { $set: updateFields }
        );

        if (result.modifiedCount === 0) {
          return res
            .status(404)
            .send({ message: "User not found or no changes made" });
        }

        res.send({ message: "User profile updated" });
      } catch (error) {
        console.error(error);
        res.status(500).send({ message: "Server error" });
      }
    });

    // New: Admin stats route
    app.get("/admin/stats", verifyJWT , verifyRole("admin"), async (req, res) => {
      try {
        // Total Payment (sum all bookings price)
        const totalPaymentAgg = await bookingsCollection
          .aggregate([
            { $group: { _id: null, totalPayment: { $sum: "$price" } } },
          ])
          .toArray();
        const totalPayment = totalPaymentAgg[0]?.totalPayment || 0;

        // Total Tour Guides count
        const totalTourGuides = await tourGuidesCollection.countDocuments();

        // Total Packages count
        const totalPackages = await toursCollection.countDocuments();

        // Total Clients (tourists) count
        const totalClients = await usersCollection.countDocuments({
          role: "tourist",
        });

        // Total Stories count
        const totalStories = await storiesCollection.countDocuments();

        res.send({
          totalPayment,
          totalTourGuides,
          totalPackages,
          totalClients,
          totalStories,
        });
      } catch (error) {
        console.error(error);
        res.status(500).send({ message: "Server error" });
      }
    });

    app.get("/admin/assigned-tours", async (req, res) => {
      try {
        const bookings = await bookingsCollection.find().toArray();

        res.send(bookings);
      } catch (error) {
        res.status(500).send({ message: "Failed to fetch assigned tours" });
      }
    });

    // ----- TOURS ROUTES -----

    app.get("/tours-package", async (req, res) => {
      const tours = await toursCollection.find().toArray();
      res.send(tours);
    });



    app.get("/tours-package/:id", verifyJWT , async (req, res) => {
      const { id } = req.params;
      const tour = await toursCollection.findOne({ _id: new ObjectId(id) });
      if (!tour) return res.status(404).send({ message: "Tour not found" });
      res.send(tour);
    });

    app.get("/random-tours",  async (req, res) => {
      const result = await toursCollection
        .aggregate([{ $sample: { size: 3 } }])
        .toArray();
      res.send(result);
    });





// Add New Tour Package (Admin Only)
// app.post("/packages", verifyRole("admin"), async (req, res) => {
//   try {
//     const newPackage = req.body;

//     // Validate required fields
//     const requiredFields = [
//       "id",
//       "photo",
//       "type",
//       "title",
//       "price",
//       "location",
//       "duration",
//       "rating",
//       "available",
//       "description"
//     ];
//     const missing = requiredFields.filter((field) => !newPackage[field]);

//     if (missing.length) {
//       return res
//         .status(400)
//         .send({ message: `Missing fields: ${missing.join(", ")}` });
//     }

//     const result = await toursCollection.insertOne(newPackage);
//     res.status(201).send({
//       message: "Tour package added successfully",
//       insertedId: result.insertedId,
//     });
//   } catch (error) {
//     console.error("Error adding package:", error);
//     res.status(500).send({ message: "Internal Server Error" });
//   }
// });


app.post("/packages" , verifyJWT , verifyRole("admin"),   async(req ,  res)=>{
  const newPackage = req.body ;
  const result = await toursCollection.insertOne(newPackage)
  res.send(result)
})

    // ----- TOUR GUIDES ROUTES -----

    app.get("/tour-guides", verifyJWT ,   async (req, res) => {
      const guides = await  tourGuidesCollection.find().toArray();
      res.send(guides);
    });
    app.get("/guides/:email", async (req, res) => {
  const email = req.params.email;
  const guide = await guidesCollection.findOne({ email });
  if (!guide) return res.status(404).send({ message: "Guide not found" });
  res.send(guide);
});

    app.get("/random-guides",verifyJWT , async (req, res) => {
      const result = await tourGuidesCollection
        .aggregate([{ $sample: { size: 6 } }])
        .toArray();
      res.send(result);
    });

    app.get("/guides/:email", async (req, res) => {
      const { email } = req.params;
      const result = await tourGuidesCollection.findOne({ email });
      res.send(result);
    });

    app.post("/apply-guide", verifyJWT ,  async (req, res) => {
      const applyData = req.body;
      const guideResult = await tourGuidesCollection.insertOne(applyData);

      // Role Update: tourist -> guide
      await usersCollection.updateOne(
        { userEmail: applyData.email },
        { $set: { role: "guide" } }
      );

      res.send(guideResult);
    });
    // Get all pending tour guide applications
app.get('/pending-guides', verifyJWT , verifyRole("admin"),  async (req, res) => {
  try {
    const query = {status : "pending"}
    const guides = await tourGuidesCollection.find(query).toArray();
    res.send(guides);
  } catch (err) {
    res.status(500).send({ message: "Error fetching pending guides" });
  }
});

// Approve a guide: update user role
app.put('/users/role/:email', verifyJWT , verifyRole("admin"),  async (req, res) => {
  const email = req.params.email;
  const { role } = req.body;
  const status = await tourGuidesCollection.updateOne({  email: email } , { $set : {
    status : "accepted"
  }})
  const result = await usersCollection.updateOne(
    { email: email },
    { $set: { role }  }
  );
  res.send(result);
});

// Reject (delete) the application
app.delete('/pending-guides/:email', verifyJWT , verifyRole("admin"),  async (req, res) => {
  const email = req.params.email;
  const result = await tourGuidesCollection.deleteOne({ userEmail: email });
  res.send(result);
});


    // ----- BOOKINGS ROUTES -----

  app.get("/bookings/:id", verifyJWT, async (req, res) => {
const id = req.params.id
console.log(id)
const query = { _id : new ObjectId(id) }


  const bookings = await bookingsCollection
    .find(query)
    .toArray();
  res.send(bookings);
});


    app.delete("/cancel-booking/:id", verifyJWT ,  async (req, res) => {
      const { id } = req.params;
      const result = await bookingsCollection.deleteOne({
        _id: new ObjectId(id),
      });
      if (result.deletedCount === 0)
        return res.status(404).send({ message: "Booking not found" });
      res.send({ message: "Booking cancelled" });
    });



app.post("/bookings" , verifyJWT ,  async(req,res)=>{
  const newBookings = req.body
  console.log(newBookings)
  const tourId = newBookings.tourId
  console.log(tourId)
  const result = await bookingsCollection.insertOne(newBookings)
  res.send(result)
})

app.get("/bookings", verifyJWT, async (req, res) => {
  const email = req.query.email;

  if (!email) return res.status(400).send({ message: "Email required" });

  const bookings = await bookingsCollection.find({ touristEmail: email }).toArray();

  res.send(bookings);
});

    // ----- STORIES ROUTES -----

    app.post("/stories", verifyJWT , async (req, res) => {
      const { title, story, imageList, email } = req.body;
      if (!title || !story || !imageList)
        return res.status(400).send({ message: "All fields required" });

      const newStory = {
        title,
        story,
        imageList,
        createdAt: new Date(),
        email,
      };
      const result = await storiesCollection.insertOne(newStory);
      res
        .status(201)
        .send({ message: "Story submitted", storyId: result.insertedId });
    });

    app.get("/stories",  async (req, res) => {
      const result = await storiesCollection.find().toArray();
      res.send(result);
    });

    app.get("/stories/:id", verifyJWT ,   async (req, res) => {
      const id = req.params.id;
      const story = await storiesCollection.findOne({ _id: new ObjectId(id) });
      if (!story) return res.status(404).send({ message: "Story not found" });
      res.send(story);
    });

    app.delete("/stories/:id", verifyJWT ,   async (req, res) => {
      const id = req.params.id ;
      const email = req.query.email;
      const story = await storiesCollection.findOne({ _id: new ObjectId(id) });
      if (!story || story.email !== email)
        return res.status(403).send({ message: "Unauthorized or not found" });

      const result = await storiesCollection.deleteOne({
        _id: new ObjectId(id),
      });
      res.send(result);
    });

    app.put("/stories/:id", verifyJWT ,   async (req, res) => {
      const { title, story } = req.body;
      const result = await storiesCollection.updateOne(
        { _id: new ObjectId(req.params.id) },
        { $set: { title, story } }
      );
      res.send(result);
    });

    app.patch("/stories/:id/add-image", verifyJWT ,  async (req, res) => {
      const { imageUrl, email } = req.body;
      const result = await storiesCollection.updateOne(
        { _id: new ObjectId(req.params.id), email },
        { $push: { imageList: imageUrl } }
      );
      res.send(result);
    });

    app.patch("/stories/:id/remove-image",verifyJWT ,  async (req, res) => {
      const { imageUrl, email } = req.body;
      const result = await storiesCollection.updateOne(
        { _id: new ObjectId(req.params.id), email },
        { $pull: { imageList: imageUrl } }
      );
      res.send(result);
    });
















     // Stripe Payment Intent
    app.post("/create-payment-intent", verifyJWT, async (req, res) => {
     try{
       const amountInCents = req.body.amountInCents;
      const paymentIntent = await stripe.paymentIntents.create({
        amount: amountInCents,
        currency: "usd",
        payment_method_types: ["card"],
      });
      res.send({ clientSecret: paymentIntent.client_secret });
     }
     catch(error){
      console.log(error.message)
     }
    });






    app.put("/updatePayment/:id", verifyJWT, async (req, res) => {
      const { transactionId, paymentStatus } = req.body;
      const id = req.params.id;

      if (!transactionId || !paymentStatus || !id) {
        return res.status(400).send({ message: "Missing required fields" });
      }

      try {
        const query = { _id: new ObjectId(id) };

        const paidAt = new Date();
        const paidDate = paidAt.toLocaleDateString("en-GB");
        const paidTime = paidAt.toLocaleTimeString("en-US");

        const updateDoc = {
          $set: {
            transactionId,
            paymentStatus,
            paidAt,
            paidDate,
            paidTime,
          },
        };

        const result = await bookingsCollection.updateOne(query, updateDoc);

        if (result.modifiedCount === 0) {
          return res
            .status(404)
            .send({ message: "Parcel not found or not updated" });
        }

        res.send({
          message: "Payment info updated successfully",
          updatedId: id,
          paidDate,
          paidTime,
        });
      } catch (err) {
        console.error("Update payment error:", err);
        res.status(500).send({ message: "Internal server error" });
      }
    });

      app.post("/savePayments", verifyJWT, async (req, res) => {
      try {
        const newPayment = req.body;
        const result = await paymentCollection.insertOne(newPayment);
        res.status(201).send(result);
      } catch (err) {
        console.log("err in payment save", err);
        res.status(500).send({ message: " failed to save payments" });
      }
    });

    app.get("/savedPayments", verifyJWT, async (req, res) => {
      const email = req.query.email;
      const query = email ? { email: email } : {};
      const option = { sort: { paidAt: -1 } };
      const result = await paymentCollection.find(query, option).toArray();
      res.send(result);
    });


  } finally {
    // Do not close for dev environment
  }
}

run().catch(console.dir);

// Default route
app.get("/", (req, res) => {
  res.send("Server is running for Roavia");
});

// Start server
app.listen(port, () => {
  console.log("Server running on", port);
});
