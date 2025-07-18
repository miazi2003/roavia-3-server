const express = require("express");

const app = express();
const port = process.env.PORT || 3000;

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

    const userCollection = dataBase.collection("users");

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
      if (!user) {
        return res.status(404).send({ message: "User not found" });
      }
      res.send(user);
    });

    app.put(
      "/users/:id/role",

      async (req, res) => {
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
            return res
              .status(404)
              .send({ message: "User not found or role not updated" });
          }
          res.send({ message: "User role updated successfully" });
        } catch (err) {
          res.status(500).send({ message: "Internal server error" });
        }
      } 
    );

    // Connect the client to the server	(optional starting in v4.7)
    await client.connect();
    // Send a ping to confirm a successful connection
    await client.db("admin").command({ ping: 1 });
    console.log(
      "Pinged your deployment. You successfully connected to MongoDB!"
    );
  } finally {
    // Ensures that the client will close when you finish/error
    await client.close();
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
