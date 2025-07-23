const express = require("express");

const app = express();
const port = process.env.PORT || 3000;

const { ObjectId } = require("mongodb"); // ensure this is imported
const { MongoClient, ServerApiVersion } = require("mongodb");
const cors = require("cors");
require("dotenv").config();

app.use(cors());

app.use(express.json());

const uri = process.env.DB_MONGO_URI;

// Create a MongoClient with a MongoClientOptions object to set the Stable API version
const client = new MongoClient(uri, {
  serverApi: {
    version: ServerApiVersion.v1,
    strict: true,
    deprecationErrors: true,
  },
});

async function run() {
  try {
    const dataBase = client.db("TourManagement");
    const usersCollection = dataBase.collection("users");
    const toursCollection = dataBase.collection("tours");
    const tourGuidesCollection = dataBase.collection("tourGuides");
    const bookingsCollection = dataBase.collection("bookings");
    const storiesCollection = dataBase.collection("stories");


    // ----- User signup -----
    app.post("/users", async (req, res) => {
      const userEmail = req.body.userEmail;
      const existing = await usersCollection.findOne({ userEmail });

      if (existing) {
        return res.status(400).send({ message: "email already has an user" });
      }

      const user = req.body;
      const result = await usersCollection.insertOne(user);
      res.status(200).send(result);
    });

    app.get("/users", async (req, res) => {
      const result = await usersCollection.find().toArray();
      res.send(result);
    });

    app.get("/users/:email", async (req, res) => {
      const email = req.params.email;
      const user = await usersCollection.findOne({ userEmail: email });
      if (!user) return res.status(404).send({ message: "User not found" });
      res.send(user);
    });

    app.put("/users/:id/role", async (req, res) => {
      const id = req.params.id;
      const { role } = req.body;

      if (!ObjectId.isValid(id)) {
        return res.status(400).send({ message: "Invalid user ID" });
      }

      const query = { _id: new ObjectId(id) };
      const updateDoc = { $set: { role: role } };

      try {
        const result = await usersCollection.updateOne(query, updateDoc);
        if (result.modifiedCount === 0) {
          return res.status(404).send({ message: "User not found or role not updated" });
        }
        res.send({ message: "User role updated successfully" });
      } catch (err) {
        res.status(500).send({ message: "Internal server error" });
      }
    });

    // ----- Tour APIs -----
    app.get("/tours-package", async (req, res) => {
      try {
        const tours = await toursCollection.find().toArray();
        res.send(tours);
      } catch (error) {
        console.error("Error fetching tours:", error);
        res.status(500).send({ message: "Internal server error" });
      }
    });

    app.get("/tours-package/:id", async (req, res) => {
      const { id } = req.params;
      try {
        const tour = await toursCollection.findOne({ _id: new ObjectId(id) });
        if (!tour) return res.status(404).send({ message: "Tour not found" });
        res.send(tour);
      } catch (error) {
        console.error("Error fetching tour by ID:", error);
        res.status(500).send({ message: "Server error" });
      }
    });

    app.get("/random-tours", async (req, res) => {
      try {
        const result = await toursCollection.aggregate([{ $sample: { size: 3 } }]).toArray();
        res.send(result);
      } catch (err) {
        console.error("Error fetching random tours:", err);
        res.status(500).send({ message: "Internal server error" });
      }
    });

    // ----- Tour guide APIs -----
    app.get("/tour-guides", async (req, res) => {
      try {
        const guides = await tourGuidesCollection.find().toArray();
        res.send(guides);
      } catch (error) {
        console.error("Error fetching guides:", error);
        res.status(500).send({ message: "Server error" });
      }
    });

    app.get("/random-guides", async (req, res) => {
      try {
        const result = await tourGuidesCollection.aggregate([{ $sample: { size: 6 } }]).toArray();
        res.send(result);
      } catch (err) {
        console.error("Error fetching random tourGuides:", err);
        res.status(500).send({ message: "Internal server error" });
      }
    });



    app.get("/guides/:email" , async(req,res)=>{
      const {email} = req.params;
      const query = {
        email : email
      }
      const result = await tourGuidesCollection.findOne(query)
      res.send(result)
    })



    app.post("/apply-guides" , async(req , res)=>{
      const applyData = req.body;
      const result = await tourGuidesCollection.insertMany(applyData)
      res.send(result)
    })


    // ----- Booking APIs -----

    // POST: Store a new booking
    app.post("/bookings", async (req, res) => {
      try {
        const booking = req.body;
        const requiredFields = [
          "packageName",
          "touristName",
          "touristEmail",
          "price",
          "tourDate",
          "guideName",
          "status",
        ];

        const missingFields = requiredFields.filter((field) => !booking[field]);
        if (missingFields.length) {
          return res.status(400).send({
            message: `Missing required fields: ${missingFields.join(", ")}`,
          });
        }

        const result = await bookingsCollection.insertOne(booking);
        res.status(201).send({
          message: "Booking created successfully",
          bookingId: result.insertedId,
        });
      } catch (error) {
        console.error("Error creating booking:", error);
        res.status(500).send({ message: "Internal server error" });
      }
    });

    // GET: Get bookings by email
    app.get("/bookings", async (req, res) => {
      const email = req.query.email;
      if (!email) return res.status(400).send({ message: "Email required" });

      try {
        const bookings = await bookingsCollection.find({ touristEmail: email }).toArray();
        res.send(bookings);
      } catch (error) {
        console.error("Error fetching bookings:", error);
        res.status(500).send({ message: "Internal server error" });
      }
    });

    // DELETE: Cancel booking
    app.delete("/cancel-booking/:id", async (req, res) => {
      const { id } = req.params;

      try {
        const result = await bookingsCollection.deleteOne({ _id: new ObjectId(id) });

        if (result.deletedCount === 0) {
          return res.status(404).send({ success: false, message: "Booking not found" });
        }

        res.send({ success: true, message: "Booking cancelled successfully" });
      } catch (error) {
        console.error("Error cancelling booking:", error);
        res.status(500).send({ message: "Internal server error" });
      }
    });



    //add stories
    app.post("/stories", async (req, res) => {
  try {
    const { title, story, imageList , email} = req.body;

    // Basic validation
    if (!title || !story || !imageList) {
      return res.status(400).send({ message: "All fields are required" });
    }

    const newStory = {
      title,
      story,
      imageList,
      createdAt: new Date(),
      email
    };

    const result = await storiesCollection.insertOne(newStory);

    res.status(201).send({
      message: "Story submitted successfully",
      storyId: result.insertedId,
    });
  } catch (error) {
    console.error("Error saving story:", error);
    res.status(500).send({ message: "Internal server error" });
  }
});
 



//239-284 manage stories
  //get stories
  app.get("/stories", async (req, res) => {
  const result = await storiesCollection.find().toArray();
  res.send(result);
});
// ✅ Get single story by ID
app.get("/stories/:id", async (req, res) => {
  try {
    const id = req.params.id;
    const story = await storiesCollection.findOne({ _id: new ObjectId(id) });
    if (!story) {
      return res.status(404).send({ message: "Story not found" });
    }
    res.send(story);
  } catch (err) {
    console.error("Error fetching single story:", err);
    res.status(500).send({ message: "Internal server error" });
  }
});

//delete stories
app.delete("/stories/:id", async (req, res) => {
  const id = req.params.id;
  const email = req.query.email;
  const story = await storiesCollection.findOne({ _id: new ObjectId(id) });
  if (!story || story.email !== email) {
    return res.status(403).send({ message: "Unauthorized or story not found" });
  }
  const result = await storiesCollection.deleteOne({ _id: new ObjectId(id) });
  res.send(result);
});
// update stories
app.put("/stories/:id", async (req, res) => {
  const { title, story } = req.body;
  const result = await storiesCollection.updateOne(
    { _id: new ObjectId(req.params.id) },
    { $set: { title, story } }
  );
  res.send(result);
});


//push image
app.patch("/stories/:id/add-image", async (req, res) => {
  const { imageUrl, email } = req.body;
  const result = await storiesCollection.updateOne(
    { _id: new ObjectId(req.params.id), email },
    { $push: { imageList: imageUrl } }
  );
  res.send(result);
});
//remove image
app.patch("/stories/:id/remove-image", async (req, res) => {
  const { imageUrl, email } = req.body;
  const result = await storiesCollection.updateOne(
    { _id: new ObjectId(req.params.id), email },
    { $pull: { imageList: imageUrl } }
  );
  res.send(result);
});








    // ✅ MongoDB Ping Test
    await client.connect();
    await client.db("admin").command({ ping: 1 });
    console.log("✅ Connected to MongoDB!");
  } finally {
    // Optionally close in production (but leave open in dev for hot reload)
  }
}

run().catch(console.dir);

app.get("/", (req, res) => {
  console.log("server running");
  res.send("server is cooking for roavia");
});

app.listen(port, () => {
  console.log("server running on ", port);
});
