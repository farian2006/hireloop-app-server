import express from "express";
import cors from "cors";
import { MongoClient, ObjectId } from "mongodb";
import "dotenv/config";
import Stripe from "stripe";

const app = express();
const port = process.env.PORT || 5000;
const stripe = new Stripe(process.env.STRIPE_SECRET_KEY);

const client = new MongoClient(
  `mongodb://${process.env.DB_USER}:${process.env.DB_PASSWORD}@ac-6bz1cgi-shard-00-00.sirnlfh.mongodb.net:27017,ac-6bz1cgi-shard-00-01.sirnlfh.mongodb.net:27017,ac-6bz1cgi-shard-00-02.sirnlfh.mongodb.net:27017/?ssl=true&replicaSet=atlas-jcpjqo-shard-0&authSource=admin`,
);

app.use(express.json());
app.use(cors());

export async function connectToMongoDB() {
  try {
    await client.connect();
    console.log("You successfully connected to MongoDB!");
    return client;
  } catch (err) {
    console.dir(err);
  }
}

const connectedClient = await connectToMongoDB();
const database = connectedClient.db("hireloopdb");
const users = database.collection("user");
const jobs = database.collection("jobs");
const applications = database.collection("applications");
const payments = database.collection("payments");

app.get("/", (req, res) => {
  res.send("Server Working");
});

//users load to Frontend
app.get("/users", async (req, res) => {
  const result = await users.find({}).toArray();
  res.send(result);
});

app.get("/users/:id/premium", async (req, res) => {
  const id = req.params.id;
  const query = { _id: new ObjectId(id) };
  const result = await users.findOne(query, { projection: { premium: 1 } });
  res.send(result);
});

//New Jobs API
app.post("/jobs", async (req, res) => {
  const job = req.body;
  const result = await jobs.insertOne(job);
  res.send(result);
});

//Jobs Data Find Api

app.get("/jobs", async (req, res) => {
  const query = {};

  console.log(req.query);
  if (req.query) {
    if (req.query.jobType) {
      query.jobType = req.query.jobType;
    }
    if (req.query.remoteAllowed) {
      query.remoteAllowed = req.query.remoteAllowed === "true";
    }
    if (req.query.jobCategory) {
      query.jobCategory = req.query.jobCategory;
    }
    if (req.query.recruiterId && req.query.recruiterId !== "undefined") {
      try {
        const { ObjectId } = require("mongodb");
        query.recruiter_id = new ObjectId(req.query.recruiterId);
      } catch {
        query.recruiter_id = req.query.recruiterId;
      }
    }
    if (req.query.search) {
      query.$or = [
        { jobTitle: { $regex: req.query.search, $options: "i" } },
        { jobCategory: { $regex: req.query.search, $options: "i" } },
        { companyName: { $regex: req.query.search, $options: "i" } },
      ];
    }
  }
  const cursor = jobs.find(query);
  const result = await cursor.toArray();
  res.send(result);
});
//Job Details API
app.get(`/jobs/:id`, async (req, res) => {
  const id = req.params.id;
  const query = { _id: new ObjectId(id) };
  const result = await jobs.findOne(query);
  res.send(result);
});

//Jobs Delete API
app.delete("/jobs/:id", async (req, res) => {
  const id = req.params.id;
  const query = { _id: new ObjectId(id) };
  const result = await jobs.deleteOne(query);
  res.send(result);
});

//Application Related API
app.post("/applications", async (req, res) => {
  const application = req.body;
  const result = await applications.insertOne(application);
  res.send(result);
});
app.get("/applications", async (req, res) => {
  const query = {};
  if (req.query.applicantId) {
    query.userId = req.query.applicantId;
  }

  if (req.query.jobId) {
    query.jobId = req.query.jobId;
  }

  const cursor = applications.find(query);
  const result = await cursor.toArray();
  res.send(result);
});

//Applications Count
app.get("/applications/count", async (req, res) => {
  const query = {};
  if (req.query.applicantId) {
    query.userId = req.query.applicantId;
  }
  const result = await applications.countDocuments(query);
  res.send({ count: result });
});

//Payments Related API
app.post("/payments/checkout-verify", async (req, res) => {
  const { sessionId } = req.body;
  const { status, payment_status, customer_email, metadata, payment_intent } =
    await stripe.checkout.sessions.retrieve(sessionId);

  if (status === "complete" && payment_status === "paid") {
    const sessionQuery = { sessionId };

    const exsisitingPayment = await payments.findOne(sessionQuery);
    if (exsisitingPayment) {
      return res.send({ success: false, message: "Payment Already verified" });
    }
    if (!sessionId) {
      return res.send({ success: false, message: "Session ID Required" });
    }
    const payment = {
      sessionId,
      status,
      payment_status,
      customer_email,
      userId: metadata.userId,
      payment_date: new Date(),
      payment_intent,
    };

    const result = await payments.insertOne(payment);

    const query = { _id: new ObjectId(metadata.userId) };

    const updatedDoc = {
      $set: {
        premium: true,
      },
    };
    const updateResult = await users.updateOne(query, updatedDoc);
    res.send({ success: true, result, updateResult });
    return;
  }
  res.send({ success: false, message: "Payment verification Failed" });
});

app.listen(port, () => {
  console.log(`Server is running on ${port}`);
});
