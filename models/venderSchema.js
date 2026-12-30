const mongoose = require("mongoose");

const vendorSchema = new mongoose.Schema(
  {
    vendorName: { type: String, },
    spaceid: { type: String },
    upiId: { type: String, default: "", trim: true },
    contacts: [
      {
        name: { type: String, },
        mobile: { type: String, }
      }
    ],
    latitude: {
      type: String,
    },
    longitude: {
      type: String,
    },
    placetype: {
      type: String,
    },
    address: {
      type: String,

      trim: true,
    },
    password: {
      type: String,

    },
    landMark: {
      type: String,
    },
    businessHours: [
      {
        day: String,
        openTime: String,
        closeTime: String,
        is24Hours: Boolean,
        isClosed: Boolean,
      },
    ],
    visibility: { type: Boolean, default: false },

    subscriptionleft: { type: Number, default: 0 },
    previoussubscriptionleft: { type: Number, default: 0 },

    platformfee: { type: String, },//vendor
    customerplatformfee: { type: String, },//user platform fee
    subscription: { type: String, default: "false" },
    newuser: { type: String, default: "false" },
    trial: { type: String, default: "false" },
    subscriptionenddate: { type: String, },
    image: {
      type: String,
    },
    vendorId: {
      type: String,
      unique: true
    },

    fcmTokens: { type: [String], default: [] },
    status: { type: String, default: "pending" },
    handlingFee: { type: String, default: "" },
    parkingEntries: [{
      type: {
        type: String,

      },
      count: {
        type: String
      },


    }],
    otp: { type: String },
    otpExpiresAt: { type: Date },
    // Toggle states for Book, Print, Exit, and Vehicle Upload
    bookEnabled: { type: Boolean, default: false },
    printEnabled: { type: Boolean, default: false },
    exitEnabled: { type: Boolean, default: false },
    vehicleUploadEnabled: { type: Boolean, default: false },
    bookAndShowEnabled: { type: Boolean, default: true },
    valetEnabled: { type: Boolean, default: false },
    valetCharge: { type: String, default: "0" },
    fosEnabled: { type: Boolean, default: false },
    fosProviders: { type: [String], default: [] },
    boomBarrierEnabled: { type: Boolean, default: false },
    customerPaymentEnabled: { type: Boolean, default: true },
    vehicleReturnTime: { type: String, default: "20" },
    accountant: { type: [String], default: [] },
    subUnits: { type: [String], default: [] },
    maxBikeAmount: { type: String, default: "0" },
    maxCarAmount: { type: String, default: "0" },
    maxOthersAmount: { type: String, default: "0" },
    maxCarBaseAmount: { type: String, default: "0" },
    maxCarValetOption: { type: String, default: "without_valet" }
  },
  { timestamps: true }
);


module.exports = mongoose.model("Vendor", vendorSchema);