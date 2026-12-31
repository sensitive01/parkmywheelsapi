const Parking = require('../../../models/chargesSchema');
const vendorModel = require('../../../models/venderSchema');
const Booking = require("../../../models/bookingSchema");
const Parkingcharges = require("../../../models/chargesSchema");
const mongoose = require('mongoose');
const { DateTime } = require('luxon');

// Central helper to check if booking is a pass or subscription (caps should strictly apply to Instant Parking only)
const isPassOrSubscription = (booking) => {
  if (!booking) return false;
  const sts = (booking.sts || "").toString().toLowerCase().trim();
  const bookType = (booking.bookType || "").toString().toLowerCase().trim();
  const subType = (booking.subsctiptiontype || "").toString().trim();

  if (subType !== "") return true;
  if (["subscription", "weekly", "15day", "monthly"].includes(sts)) return true;
  if (/^\d+hr$/i.test(sts)) return true;
  if (["weekly", "monthly", "subscription", "12 hours", "24 hours", "48 hours", "72 hours", "fullday", "full day", "pass"].includes(bookType)) {
    return true;
  }
  return false;
};

// Central helper to enforce maximum parking fee caps per vehicle type
const applyMaxCap = (amount, vehicleType, vendor) => {
  if (!vendor || amount === undefined || amount === null) return amount;
  const numAmount = parseFloat(amount);
  if (isNaN(numAmount)) return amount;

  const vType = (vehicleType || '').toLowerCase();
  let maxCap = 0;
  if (vType.includes('bike')) {
    maxCap = parseFloat(vendor.maxBikeAmount) || 0;
  } else if (vType.includes('car')) {
    maxCap = parseFloat(vendor.maxCarAmount) || 0;
  } else {
    maxCap = parseFloat(vendor.maxOthersAmount) || 0;
  }

  if (maxCap > 0 && numAmount > maxCap) {
    return maxCap;
  }
  return numAmount;
};

// Corrected path for vendorModel
const parkingCharges = async (req, res) => {
  const { vendorid, charges } = req.body;

  try {
    if (!vendorid || !charges || !Array.isArray(charges)) {
      return res.status(400).json({ message: "Invalid input data" });
    }

    const existingVendor = await Parking.findOne({ vendorid });

    // Fetch the vendor's parking entries to check counts
    const vendorData = await vendorModel.findOne({ _id: vendorid }, { parkingEntries: 1 });
    if (!vendorData) {
      return res.status(404).json({ message: "Vendor not found" });
    }

    const parkingEntries = vendorData.parkingEntries.reduce((acc, entry) => {
      const type = entry.type.trim();
      acc[type] = parseInt(entry.count) || 0;
      return acc;
    }, {});

    // Check counts before adding charges
    const carCount = parkingEntries["Cars"] || 0;
    const bikeCount = parkingEntries["Bikes"] || 0;
    const otherCount = parkingEntries["Others"] || 0;

    for (const newCharge of charges) {
      if (newCharge.category === "Car" && carCount === 0) {
        return res.status(400).json({ message: "Cannot add charges for Cars as count is 0" });
      }
      if (newCharge.category === "Bike" && bikeCount === 0) {
        return res.status(400).json({ message: "Cannot add charges for Bikes as count is 0" });
      }
      if (newCharge.category === "Others" && otherCount === 0) {
        return res.status(400).json({ message: "Cannot add charges for Others as count is 0" });
      }
    }

    const MINIMUM_CHARGE_IDS = new Set(["A", "E", "I"]);

    if (existingVendor) {
      const minGroups = new Map();
      const regularCharges = [];

      charges.forEach((newCharge) => {
        if (MINIMUM_CHARGE_IDS.has(String(newCharge.chargeid || "").toUpperCase())) {
          const key = `${newCharge.category}__${newCharge.chargeid}`;
          if (!minGroups.has(key)) minGroups.set(key, []);
          minGroups.get(key).push(newCharge);
        } else {
          regularCharges.push(newCharge);
        }
      });

      minGroups.forEach((rows, key) => {
        const [category, chargeid] = key.split("__");
        existingVendor.charges = existingVendor.charges.filter(
          (c) => !(c.category === category && c.chargeid === chargeid)
        );
        rows.forEach((row) => existingVendor.charges.push(row));
      });

      regularCharges.forEach((newCharge) => {
        const existingCharge = existingVendor.charges.find(
          (charge) => charge.chargeid === newCharge.chargeid
        );

        if (existingCharge) {
          existingCharge.type = newCharge.type || existingCharge.type;
          existingCharge.amount = newCharge.amount || existingCharge.amount;
          existingCharge.category = newCharge.category || existingCharge.category;
        } else {
          existingVendor.charges.push(newCharge);
        }
      });
      await existingVendor.save();
      return res.status(201).json({
        message: "Charges updated successfully",
        vendor: existingVendor,
      });
    }

    const newVendor = new Parking({ vendorid, charges });
    await newVendor.save();

    res.status(201).json({
      message: "Vendor created successfully",
      vendor: newVendor,
    });
  } catch (error) {
    console.error("Error managing parking charges:", error);
    res.status(500).json({ message: "Server error", error: error.message });
  }
};

const updateExtraParkingDataCar = async (req, res) => {
  try {
    const { vendorId } = req.params;
    const { fulldaycar } = req.body;

    if (!vendorId || fulldaycar === undefined) {
      return res.status(400).json({ message: "Missing required fields: vendorId or fulldayCar" });
    }

    const updatedVendor = await Parking.findOneAndUpdate(
      { vendorid: vendorId },
      { $set: { fulldaycar: fulldaycar } },
      { new: true } // Return the updated document
    );

    if (!updatedVendor) {
      return res.status(404).json({ message: "Vendor not found" });
    }

    res.status(200).json({
      message: "Full day car data updated successfully",
      data: updatedVendor
    });

  } catch (error) {
    console.error("Error in updateExtraParkingDataCar:", error);
    res.status(500).json({
      message: "Error updating extra parking data",
      error: error.message
    });
  }
};

const updateExtraParkingDataBike = async (req, res) => {
  try {
    const { vendorId } = req.params;
    const { fulldaybike } = req.body;

    if (!vendorId || fulldaybike === undefined) {
      return res.status(400).json({ message: "Missing required fields: vendorId or fulldaybike" });
    }

    const updatedVendor = await Parking.findOneAndUpdate(
      { vendorid: vendorId },
      { $set: { fulldaybike: fulldaybike } },
      { new: true } // Return the updated document
    );

    if (!updatedVendor) {
      return res.status(404).json({ message: "Vendor not found" });
    }

    res.status(200).json({
      message: "Full day car data updated successfully",
      data: updatedVendor
    });

  } catch (error) {
    console.error("Error in updateExtraParkingDatabike:", error);
    res.status(500).json({
      message: "Error updating extra parking data",
      error: error.message
    });
  }
};


const updateExtraParkingDataOthers = async (req, res) => {
  try {
    const { vendorId } = req.params;
    const { fulldayothers } = req.body;

    if (!vendorId || fulldayothers === undefined) {
      return res.status(400).json({ message: "Missing required fields: vendorId or fulldayothers" });
    }

    const updatedVendor = await Parking.findOneAndUpdate(
      { vendorid: vendorId },
      { $set: { fulldayothers: fulldayothers } },
      { new: true } // Return the updated document
    );

    if (!updatedVendor) {
      return res.status(404).json({ message: "Vendor not found" });
    }

    res.status(200).json({
      message: "Full day car data updated successfully",
      data: updatedVendor
    });

  } catch (error) {
    console.error("Error in updateExtraParkingDataCar:", error);
    res.status(500).json({
      message: "Error updating extra parking data",
      error: error.message
    });
  }
};
// PUT /vendor/updateenable/:vendorId
const updateEnabledVehicles = async (req, res) => {
  try {
    const { vendorId } = req.params;
    const {
      carEnabled,
      bikeEnabled,
      othersEnabled,
      carTemporary,
      bikeTemporary,
      othersTemporary,
      carFullDay,
      bikeFullDay,
      othersFullDay,
      carMonthly,
      bikeMonthly,
      othersMonthly,
      carWeekly,
      bikeWeekly,
      othersWeekly,
      car15Day,
      bike15Day,
      others15Day,
      car12h,
      bike12h,
      others12h,
      car48h,
      bike48h,
      others48h,
      car72h,
      bike72h,
      others72h,
    } = req.body;

    if (
      !vendorId ||
      carEnabled === undefined ||
      bikeEnabled === undefined ||
      othersEnabled === undefined ||
      carTemporary === undefined ||
      bikeTemporary === undefined ||
      othersTemporary === undefined ||
      carFullDay === undefined ||
      bikeFullDay === undefined ||
      othersFullDay === undefined ||
      carMonthly === undefined ||
      bikeMonthly === undefined ||
      othersMonthly === undefined ||
      carWeekly === undefined ||
      bikeWeekly === undefined ||
      othersWeekly === undefined ||
      car15Day === undefined ||
      bike15Day === undefined ||
      others15Day === undefined ||
      car12h === undefined ||
      bike12h === undefined ||
      others12h === undefined ||
      car48h === undefined ||
      bike48h === undefined ||
      others48h === undefined ||
      car72h === undefined ||
      bike72h === undefined ||
      others72h === undefined
    ) {
      return res.status(400).json({ message: "Missing required fields" });
    }

    const updatedVendor = await Parking.findOneAndUpdate(
      { vendorid: vendorId },
      {
        $set: {
          carenable: carEnabled.toString(),
          bikeenable: bikeEnabled.toString(),
          othersenable: othersEnabled.toString(),

          cartemp: carTemporary.toString(),
          biketemp: bikeTemporary.toString(),
          otherstemp: othersTemporary.toString(),

          carfullday: carFullDay.toString(),
          bikefullday: bikeFullDay.toString(),
          othersfullday: othersFullDay.toString(),

          carmonthly: carMonthly.toString(),
          bikemonthly: bikeMonthly.toString(),
          othersmonthly: othersMonthly.toString(),

          carweekly: carWeekly.toString(),
          bikeweekly: bikeWeekly.toString(),
          othersweekly: othersWeekly.toString(),

          car15day: car15Day.toString(),
          bike15day: bike15Day.toString(),
          others15day: others15Day.toString(),

          car12h: car12h.toString(),
          bike12h: bike12h.toString(),
          others12h: others12h.toString(),

          car48h: car48h.toString(),
          bike48h: bike48h.toString(),
          others48h: others48h.toString(),

          car72h: car72h.toString(),
          bike72h: bike72h.toString(),
          others72h: others72h.toString(),
        },
      },
      { new: true }
    );

    if (!updatedVendor) {
      return res.status(404).json({ message: "Vendor not found" });
    }

    res.status(200).json({
      message: "Enabled vehicles and parking options updated successfully",
      data: updatedVendor,
    });
  } catch (error) {
    console.error("Error updating enabled vehicles:", error);
    res.status(500).json({ message: "Error updating enabled vehicles", error: error.message });
  }
};

const updatelistv = async (req, res) => {
  try {
    const { vendorId } = req.params;
    const {
      carTemporary,
      bikeTemporary,
      othersTemporary,
      carFullDay,
      bikeFullDay,
      othersFullDay,
      carMonthly,
      bikeMonthly,
      othersMonthly,
      carWeekly,
      bikeWeekly,
      othersWeekly,
      car15Day,
      bike15Day,
      others15Day,
      car12h,
      bike12h,
      others12h,
      car48h,
      bike48h,
      others48h,
      car72h,
      bike72h,
      others72h,
    } = req.body;

    // Check required fields
    if (
      !vendorId ||
      carTemporary === undefined ||
      bikeTemporary === undefined ||
      othersTemporary === undefined ||
      carFullDay === undefined ||
      bikeFullDay === undefined ||
      othersFullDay === undefined ||
      carMonthly === undefined ||
      bikeMonthly === undefined ||
      othersMonthly === undefined ||
      carWeekly === undefined ||
      bikeWeekly === undefined ||
      othersWeekly === undefined ||
      car15Day === undefined ||
      bike15Day === undefined ||
      others15Day === undefined ||
      car12h === undefined ||
      bike12h === undefined ||
      others12h === undefined ||
      car48h === undefined ||
      bike48h === undefined ||
      others48h === undefined ||
      car72h === undefined ||
      bike72h === undefined ||
      others72h === undefined
    ) {
      return res.status(400).json({ message: "Missing required fields" });
    }

    const updatedVendor = await Parking.findOneAndUpdate(
      { vendorid: vendorId },
      {
        $set: {
          carTemporary: carTemporary.toString(),
          bikeTemporary: bikeTemporary.toString(),
          othersTemporary: othersTemporary.toString(),
          carFullDay: carFullDay.toString(),
          bikeFullDay: bikeFullDay.toString(),
          othersFullDay: othersFullDay.toString(),
          carmonthly: carMonthly.toString(),
          bikemonthly: bikeMonthly.toString(),
          othersmonthly: othersMonthly.toString(),
          carweekly: carWeekly.toString(),
          bikeweekly: bikeWeekly.toString(),
          othersweekly: othersWeekly.toString(),
          car15day: car15Day.toString(),
          bike15day: bike15Day.toString(),
          others15day: others15Day.toString(),
          car12h: car12h.toString(),
          bike12h: bike12h.toString(),
          others12h: others12h.toString(),
          car48h: car48h.toString(),
          bike48h: bike48h.toString(),
          others48h: others48h.toString(),
          car72h: car72h.toString(),
          bike72h: bike72h.toString(),
          others72h: others72h.toString(),
        },
      },
      { new: true }
    );

    if (!updatedVendor) {
      return res.status(404).json({ message: "Vendor not found" });
    }

    res.status(200).json({
      message: "Enabled vehicles updated successfully",
      data: updatedVendor,
    });
  } catch (error) {
    console.error("Error updating enabled vehicles:", error);
    res.status(500).json({
      message: "Error updating enabled vehicles",
      error: error.message,
    });
  }
};

// GET /vendor/fetchenable/:vendorId
const getEnabledVehicles = async (req, res) => {
  try {
    const { vendorId } = req.params;
    if (!vendorId) {
      return res.status(400).json({ message: "vendorId is required" });
    }

    const vendorData = await Parking.findOne({ vendorid: vendorId });

    if (!vendorData) {
      return res.status(404).json({ message: "Vendor not found" });
    }

    res.status(200).json({
      carEnabled: vendorData.carenable === "true",
      bikeEnabled: vendorData.bikeenable === "true",
      othersEnabled: vendorData.othersenable === "true",
      carTemporary: vendorData.cartemp === "true",
      bikeTemporary: vendorData.biketemp === "true",
      othersTemporary: vendorData.otherstemp === "true",
      carFullDay: vendorData.carfullday === "true",
      bikeFullDay: vendorData.bikefullday === "true",
      othersFullDay: vendorData.othersfullday === "true",
      carMonthly: vendorData.carmonthly === "true",
      bikeMonthly: vendorData.bikemonthly === "true",
      othersMonthly: vendorData.othersmonthly === "true",
      carWeekly: vendorData.carweekly === "true",
      bikeWeekly: vendorData.bikeweekly === "true",
      othersWeekly: vendorData.othersweekly === "true",
      car15Day: vendorData.car15day === "true",
      bike15Day: vendorData.bike15day === "true",
      others15Day: vendorData.others15day === "true",
      car12h: vendorData.car12h === "true",
      bike12h: vendorData.bike12h === "true",
      others12h: vendorData.others12h === "true",
      car48h: vendorData.car48h === "true",
      bike48h: vendorData.bike48h === "true",
      others48h: vendorData.others48h === "true",
      car72h: vendorData.car72h === "true",
      bike72h: vendorData.bike72h === "true",
      others72h: vendorData.others72h === "true",
    });
  } catch (error) {
    console.error("Error fetching enabled vehicles:", error);
    res.status(500).json({ message: "Error fetching enabled vehicles", error: error.message });
  }
};





const getFullDayModes = async (req, res) => {
  try {
    const { vendorId } = req.params;

    const vendor = await Parking.findOne({ vendorid: vendorId });

    if (!vendor) {
      return res.status(404).json({ message: "Vendor not found" });
    }

    res.status(200).json({
      message: "Fetched full day modes",
      data: {
        fulldaycar: vendor.fulldaycar,
        fulldaybike: vendor.fulldaybike,
        fulldayothers: vendor.fulldayothers
      }
    });

  } catch (error) {
    console.error("Error fetching full day modes:", error);
    res.status(500).json({
      message: "Error fetching full day modes",
      error: error.message
    });
  }
};




const getChargesbyId = async (req, res) => {
  const { id } = req.params;

  try {
    const vendor = await Parking.findOne({ vendorid: id });

    if (!vendor) {
      return res.status(404).json({ message: `Vendor with ID ${id} not found` });
    }

    res.status(200).json({ message: "Parking Charges data fetched successfully", vendor });
  } catch (error) {
    res.status(500).json({ message: "Error retrieving Parking Charges details", error: error.message });
  }
};



const Explorecharge = async (req, res) => {
  const { id } = req.params;

  try {
    const vendor = await Parking.findOne({ vendorid: id });

    if (!vendor) {
      return res.status(404).json({ message: `Vendor with ID ${id} not found` });
    }

    // Define expected charge IDs
    const requiredChargeIds = ["A", "E"];
    
    // Create a map of available charges
    const chargeMap = new Map(
      vendor.charges.map(({ chargeid, type, amount }) => {
        const match = type.match(/0 to (\d+) hours?/);
        const formattedType = match ? `${match[1]} Hour(s)` : type;
        return [chargeid, { type: formattedType, amount }];
      })
    );

    // Ensure both "A" and "E" exist, otherwise return default values
    const filteredCharges = requiredChargeIds.map(chargeid => 
      chargeMap.get(chargeid) || { type: "N/A", amount: "0" }
    );

    res.status(200).json({ message: "Parking Charges data fetched successfully", charges: filteredCharges });
  } catch (error) {
    res.status(500).json({ message: "Error retrieving Parking Charges details", error: error.message });
  }
};




const getChargesByCategoryAndType = async (req, res) => {
  const { vendorid, category, chargeid } = req.params;

  try {
    const vendor = await Parking.findOne({ vendorid });

    if (!vendor) {
      return res.status(404).json({ message: `Vendor with ID ${vendorid} not found` });
    }
    const filteredCharges = vendor.charges.filter(
      (charge) => charge.category === category && charge.chargeid === chargeid
    );

    if (filteredCharges.length === 0) {
      return res
        .status(404)
        .json({ message: `No charges found for category ${category} and type ${chargeid}` });
    }

    res.status(200).json({
      message: "Parking Charges data fetched successfully",
      charges: filteredCharges,
    });
  } catch (error) {
    console.error("Error retrieving charges:", error.message);
    res.status(500).json({ message: "Error retrieving Parking Charges details", error: error.message });
  }
};

const fetchC = async (req, res) => {
  const vendorid = req.params.id; // Extract vendorid from the URL parameter
  
  try {
    // Query the database for the vendor's charges
    const result = await Parking.findOne(
      { 
        vendorid: vendorid, 
        "charges.category": "Car", 
        "charges.chargeid": { $in: ["A", "B", "C", "D"] }
      }
    );

    // Check if the result is found and has charges
    if (!result || !result.charges || result.charges.length === 0) {
      console.log(`No charges found for vendorid: ${vendorid}.`);
      return res.status(404).json({ message: "No matching charges found." });
    }

    // Transform the charges into the desired format
    const transformedData = transformCharges(result.charges);

    // Respond with the transformed data as JSON
    return res.json(transformedData);
  } catch (error) {
    console.error("Error fetching charges for vendorid:", vendorid, error);
    return res.status(500).json({ message: "Error fetching charges." });
  }
};

// Function to transform charges into the desired format
const fetchexit = async (req, res) => {
  const vendorid = req.params.id;
  const vehicleType = req.params.vehicleType;

  const chargeConfig = {
    Car: { chargeIds: ["A", "B", "C", "D", "M", "N", "O", "P"], fullDayChargeField: 'fulldaycar' },
    Bike: { chargeIds: ["E", "F", "G", "H", "Q", "R", "S", "T"], fullDayChargeField: 'fulldaybike' },
    Others: { chargeIds: ["I", "J", "K", "L", "U", "V", "W", "X"], fullDayChargeField: 'fulldayothers' },
  };

  const config = chargeConfig[vehicleType];
  if (!config) {
    return res.status(400).json({ message: "Invalid vehicle type." });
  }

  try {
    const result = await Parking.findOne({
      vendorid: vendorid,
      "charges.category": vehicleType,
      "charges.chargeid": { $in: config.chargeIds }
    });

    if (!result || !result.charges || result.charges.length === 0) {
      console.log(`No charges found for vendorid: ${vendorid} and vehicleType: ${vehicleType}.`);
      return res.status(404).json({ message: "No matching charges found." });
    }

    const filteredCharges = result.charges.filter(charge => charge.category === vehicleType);
    if (filteredCharges.length === 0) {
      return res.status(404).json({ message: "No matching charges found." });
    }

    const transformedData = transformCharges(filteredCharges);
    const fullDayCharge = result[config.fullDayChargeField];

    return res.json({ transformedData, fullDayCharge });
  } catch (error) {
    console.error("Error fetching charges:", error);
    return res.status(500).json({ message: "Error fetching charges." });
  }
};
// Function to transform charges into the desired format
const transformCharges = (charges) => {
  return charges.map(charge => {
    console.log("Processing charge:", charge); // Log the charge being processed
    switch (charge.chargeid) {
      case 'A':
      case 'B':
      case 'C':
      case 'D':
      case 'E':
      case 'F':
      case 'G':
      case 'H':
      case 'I':
      case 'J':
      case 'K':
      case 'L':
      case 'M':
      case 'N':
      case 'O':
      case 'P':
      case 'Q':
      case 'R':
      case 'S':
      case 'T':
      case 'U':
      case 'V':
      case 'W':
      case 'X':
        return {
          type: charge.type,
          amount: charge.amount,
          category: charge.category,
          chargeid: charge.chargeid,
        };
      default:
        // console.warn(Unknown chargeid: ${charge.chargeid});
        
        return null; // Return null for unknown charge IDs
    }
  }).filter(charge => charge !== null); // Filter out null values
};


//   const { vendorid, charges } = req.body;

//   if (!vendorid || !charges || !Array.isArray(charges)) {
//     return res.status(400).send('Vendor ID and a valid charges array are required.');
//   }

//   try {

//     const categoryToUpdate = charges[0]?.category;

//     if (!categoryToUpdate) {
//       return res.status(400).send('Category is required in the charges data.');
//     }

//     const existingVendor = await Parking.findOne({ vendorid });

//     if (!existingVendor) {
//       return res.status(404).json({ message: Vendor with ID ${vendorid} not found. });
//     }

//     const filteredCharges = existingVendor.charges.filter(
//       (charge) => charge.category !== categoryToUpdate
//     );

//     const updatedCharges = [...filteredCharges, ...charges];
//     existingVendor.charges = updatedCharges;
//     await existingVendor.save();

//     res.status(200).json({
//       message: ${categoryToUpdate} charges updated successfully.,
//       vendor: existingVendor,
//     });
//   } catch (error) {
//     console.error("Error while updating charges:", error.message);
//     res.status(500).send('Server error');
//   }
// };
const fetchbookamout = async (req, res) => {
  const vendorid = req.params.id; // Extract vendorid from the URL parameter
  const vehicleType = req.params.vehicleType; // Extract vehicle type from the URL parameter

  // Define charge IDs based on vehicle type
  let chargeIds;
  switch (vehicleType) {
    case 'Car':
      chargeIds = ["A", "B", "C", "M", "N", "O", "P"];
      break;
    case 'Bike':
      chargeIds = ["E", "F", "G", "Q", "R", "S", "T"];
      break;
    case 'Others':
      chargeIds = ["I", "J", "K", "U", "V", "W", "X"];
      break;
    default:
      return res.status(400).json({ message: "Invalid vehicle type." });
  }

  try {
    // Query the database for the vendor's charges based on vehicle type
    const result = await Parking.findOne(
      { 
        vendorid: vendorid, 
        "charges.category": vehicleType, // Use vehicleType to filter charges
        "charges.chargeid": { $in: chargeIds } // Use the defined charge IDs based on vehicle type
      }
    );

    // Check if the result is found and has charges
    if (!result || !result.charges || result.charges.length === 0) {
      console.log(`No charges found for vendorid: ${vendorid} and vehicleType: ${vehicleType}.`);

      return res.status(404).json({ message: "No matching charges found." });
    }

    // Filter the charges to only include those that match the vehicleType
    const filteredCharges = result.charges.filter(charge => charge.category === vehicleType);

    // Check if any charges were found after filtering
    if (filteredCharges.length === 0) {
      // console.log(`No charges found for vendorid: ${vendorid} and vehicleType: ${vehicleType}.`);
      return res.status(404).json({ message: "No matching charges found." });
    }

    // Transform the charges into the desired format
    const transformedData = booktransformCharges(filteredCharges);

    // Respond with the transformed data as JSON
    return res.json(transformedData);
  } catch (error) {
    // console.error("Error fetching charges for vendorid:", vendorid, "and vehicleType:", vehicleType, error);
    return res.status(500).json({ message: "Error fetching charges." });
  }
};
const booktransformCharges = (charges) => {
  return charges.map(charge => {
    console.log("Processing charge:", charge); // Log the charge being processed
    let transformedCharge = null;

    switch (charge.chargeid) {
      case 'A':
      case 'B':
      case 'C':
      case 'E':
      case 'F':
      case 'G':
      case 'I':
      case 'J':
      case 'K':
      case 'M':
      case 'N':
      case 'O':
      case 'P':
      case 'Q':
      case 'R':
      case 'S':
      case 'T':
      case 'U':
      case 'V':
      case 'W':
      case 'X':
        // Create a transformed charge object
        transformedCharge = {
          type: charge.type,
          amount: charge.amount,
          category: charge.category,
          chargeid: charge.chargeid,
        };

        // Modify the type for specific charge IDs
        if (charge.chargeid === 'B' || charge.chargeid === 'F' || charge.chargeid === 'J') {
          // Extract the number of hours from the type string
          const match = charge.type.match(/Additional (\d+) hours/);
          if (match) {
            const hours = match[1]; // Get the number of hours
            transformedCharge.type = `Every ${hours} hours`; // Construct the new type string
          }
        }
        break;
      default:
        // console.warn(Unknown chargeid: ${charge.chargeid});
        break; // No action needed for unknown charge IDs
    }

    return transformedCharge; // Return the transformed charge
  }).filter(charge => charge !== null); // Filter out null values
};
const fetchbookmonth = async (req, res) => {
  const vendorid = req.params.id; // Extract vendorid from the URL parameter
  const vehicleType = req.params.vehicleType; // Extract vehicle type from the URL parameter

  // Define charge IDs based on vehicle type
  let chargeIds;
  switch (vehicleType) {
    case 'Car':
      chargeIds = ["D" ];
      break;
    case 'Bike':
      chargeIds = ["H" ];
      break;
    case 'Others':
      chargeIds = ["L"];
      break;
    default:
      return res.status(400).json({ message: "Invalid vehicle type." });
  }

  try {
    // Query the database for the vendor's charges based on vehicle type
    const result = await Parking.findOne(
      { 
        vendorid: vendorid, 
        "charges.category": vehicleType, // Use vehicleType to filter charges
        "charges.chargeid": { $in: chargeIds } // Use the defined charge IDs based on vehicle type
      }
    );

    // Check if the result is found and has charges
    if (!result || !result.charges || result.charges.length === 0) {
      console.log(`No charges found for vendorid: ${vendorid} and vehicleType: ${vehicleType}.`);

      return res.status(404).json({ message: "No matching charges found." });
    }

    // Filter the charges to only include those that match the vehicleType
    const filteredCharges = result.charges.filter(charge => charge.category === vehicleType);

    // Check if any charges were found after filtering
    if (filteredCharges.length === 0) {
      // console.log(`No charges found for vendorid: ${vendorid} and vehicleType: ${vehicleType}.`);
      return res.status(404).json({ message: "No matching charges found." });
    }

    // Transform the charges into the desired format
    const tranformedData = bookmonth(filteredCharges);

    // Fetch vendor by vendorId to get spaceid
    const vendor = await vendorModel.findOne({ vendorId: vendorid });
    let spaceid = null;
    
    // If vendor exists and has spaceid, include it in the response
    if (vendor && vendor.spaceid) {
      spaceid = vendor.spaceid;
    }

    // Respond with the transformed data and spaceid as JSON
    return res.json({
      charges: tranformedData,
      spaceid: spaceid || null
    });
  } catch (error) {
    // console.error("Error fetching charges for vendorid:", vendorid, "and vehicleType:", vehicleType, error);
    return res.status(500).json({ message: "Error fetching charges." });
  }
};
const bookmonth = (charges) => {
  return charges.map(charge => {
    console.log("Processing charge:", charge); // Log the charge being processed
    let transformedCharge = null;

    switch (charge.chargeid) {
      case 'D':
      case 'H':
      case 'L':
   
        // Create a transformed charge object
        transformedCharge = {
          type: charge.type,
          amount: charge.amount,
          category: charge.category,
          chargeid: charge.chargeid,
        };

        // Modify the type for specific charge IDs
        if (charge.chargeid === 'B' || charge.chargeid === 'F' || charge.chargeid === 'J') {
          // Extract the number of hours from the type string
          const match = charge.type.match(/Additional (\d+) hours/);
          if (match) {
            const hours = match[1]; // Get the number of hours
            transformedCharge.type = `Every ${hours} hours`; // Construct the new type string
          }
        }
        break;
      default:
        // console.warn(Unknown chargeid: ${charge.chargeid});
        break; // No action needed for unknown charge IDs
    }

    return transformedCharge; // Return the transformed charge
  }).filter(charge => charge !== null); // Filter out null values
};


const tested = async (req, res) => { 
  try {
    // Step 1: Retrieve booking information by booking ID (no need to populate)
    const booking = await Booking.findById(req.params.id);

    // Step 2: Check if booking exists
    if (!booking) {
      return res.status(404).json({ error: 'Booking not found' });
    }

    // Step 3: Ensure vehicle is in PARKED or active state
    if (booking.status !== 'PARKED' && booking.status !== 'active') {
      return res.status(400).json({ error: 'Vehicle not in parked state' });
    }

    // Step 4: Check if allCharges exists
    if (!booking.allCharges || !Array.isArray(booking.allCharges) || booking.allCharges.length === 0) {
      return res.status(400).json({ error: 'No charges found in booking. Charges may not have been saved at booking time.' });
    }

    const vendor = await vendorModel.findOne({
      $or: [{ _id: booking.vendorId }, { vendorId: booking.vendorId }]
    });

    // Step 5: Calculate parking duration
    const pDate = booking.parkedDate || booking.parkingDate;
    const pTime = booking.parkedTime || booking.parkingTime;
    const parkedDateTime = parseDateTime(pDate, pTime);
    const exitDateTime = new Date();
    const durationMs = exitDateTime - parkedDateTime;
    const durationHours = Math.max(1, Math.ceil(durationMs / (1000 * 60 * 60)));

    console.log(`Parked Duration: ${durationHours} hours`);

    // Step 6: Use charges from booking.allCharges instead of fetching from database
    const chargesData = {
      charges: booking.allCharges,
      vendorCharges: booking.vendorCharges || {}
    };

    console.log('✅ Charges from booking:', JSON.stringify(chargesData, null, 2));

    // Step 7: Calculate amount based on booking type
    let amount = 0;
    if ((booking.bookType || '').toLowerCase() === 'hourly') {
      amount = calculateHourlyFromBooking(chargesData, durationHours, booking.vehicleType);
    } else {
      const fullDayType = getFullDayTypeFromBooking(booking, booking.vehicleType);
      amount = calculateFullDayFromBooking(chargesData, parkedDateTime, exitDateTime, fullDayType, booking.vehicleType);
    }

    // Maximum cap ceiling is applicable ONLY for Instant Parking (passes and subscriptions are not capped)
    const cappedAmount = !isPassOrSubscription(booking)
      ? applyMaxCap(amount, booking.vehicleType, vendor)
      : amount;

    // Step 8: Update booking
    const updatedBooking = await Booking.findByIdAndUpdate(
      req.params.id,
      {
        amount: cappedAmount.toFixed(2),
      },
      { new: true }
    );

    // Step 9: Return response
    return res.json({
      success: true,
      booking: updatedBooking,
      payableAmount: cappedAmount.toFixed(2),
      durationHours
    });

  } catch (error) {
    console.error('Error occurred:', error);
    return res.status(500).json({ 
      success: false,
      error: error.message
    });
  }
};

// ✅ Helper to get full day type from booking.vendorCharges
function getFullDayTypeFromBooking(booking, vehicleType) {
  const lowerType = vehicleType.toLowerCase();
  const vendorCharges = booking.vendorCharges || {};
  
  switch (lowerType) {
    case 'car':
      return vendorCharges.fulldaycar || 'fullDayCharge';
    case 'bike':
      return vendorCharges.fulldaybike || 'fullDayCharge';
    case 'others':
      return vendorCharges.fulldayothers || 'fullDayCharge';
    default:
      throw new Error(`Unknown vehicle type: ${vehicleType}`);
  }
}

// ✅ Legacy function - kept for backward compatibility
function getFullDayTypeForVehicle(charges, vehicleType) {
  const lowerType = vehicleType.toLowerCase();
  switch (lowerType) {
    case 'car':
      return charges.fulldaycar || 'fullDayCharge';
    case 'bike':
      return charges.fulldaybike || 'fullDayCharge';
    case 'others':
      return charges.fulldayothers || 'fullDayCharge';
    default:
      throw new Error(`Unknown vehicle type: ${vehicleType}`);
  }
}

// Helper functions
function parseDateTime(dateStr, timeStr) {
  const [day, month, year] = dateStr.split('-');
  const [time, period] = timeStr.split(' ');
  let [hours, minutes] = time.split(':');
  
  hours = parseInt(hours);
  if (period === 'PM' && hours < 12) hours += 12;
  if (period === 'AM' && hours === 12) hours = 0;

  return new Date(year, month-1, day, hours, minutes);
}

function calculateHourly(charges, durationHours) {
  let amount = 0;
  const initialCharge = charges.charges.find(c => c.chargeid === 'A');
  
  if (initialCharge) {
    amount += parseFloat(initialCharge.amount);
    const remaining = durationHours - 1;
    
    if (remaining > 0) {
      const additionalCharge = charges.charges.find(c => 
        c.type.startsWith('Additional')
      );
      
      if (additionalCharge) {
        const hoursPerBlock = parseInt(additionalCharge.type.match(/\d+/)[0]);
        const blocks = Math.ceil(remaining / hoursPerBlock);
        amount += blocks * parseFloat(additionalCharge.amount);
      }
    }
  }
  
  return amount;
}

// ✅ Generic duration-based calculation using booking.allCharges
function calculateDurationBasedAmount(chargesData, durationHours, bookType, vehicleType) {
  const typeKey = bookType.toLowerCase();
  
  // Map booking types to durations in hours
  const durationMap = {
    'weekly': 24 * 7,
    '12 hours': 12,
    '48 hours': 48,
    '72 hours': 72,
    '24 hours': 24,
    'full day': 24 // Fallback/Compatibility
  };

  const periodHours = durationMap[typeKey] || 24;
  
  // Find the charge matching the bookType in booking.allCharges
  const charge = chargesData.charges.find(c => 
    c.type && c.type.toLowerCase() === typeKey &&
    c.category && c.category.toLowerCase() === vehicleType.toLowerCase()
  );

  if (!charge) {
    // If exact type match fails, try searching by common full day names if it's a 24h search
    if (periodHours === 24) {
       const fallbackCharge = chargesData.charges.find(c => 
         (c.type?.toLowerCase() === 'full day' || c.type?.toLowerCase() === '24 hours') &&
         c.category?.toLowerCase() === vehicleType.toLowerCase()
       );
       if (fallbackCharge) return Math.ceil(durationHours / 24) * parseFloat(fallbackCharge.amount);
    }
    throw new Error(`Charge for type "${bookType}" and vehicle ${vehicleType} not found in booking.allCharges`);
  }

  const periods = Math.max(1, Math.ceil(durationHours / periodHours));
  return periods * parseFloat(charge.amount);
}

// ✅ Full day calculation using booking.allCharges
function calculateFullDayFromBooking(chargesData, startDate, endDate, bookType, vehicleType) {

  let days = 1;

  // Calculate based on fullday type
  if (typeKey === 'full day') {
    // Count unique calendar days (midnight to midnight)
    const start = new Date(startDate);
    const end = new Date(endDate);

    // Reset time to midnight for date comparison
    const startMidnight = new Date(start.getFullYear(), start.getMonth(), start.getDate());
    const endMidnight = new Date(end.getFullYear(), end.getMonth(), end.getDate());

    // Calculate days by finding the difference in days
    const msPerDay = 1000 * 60 * 60 * 24;
    days = Math.ceil((endMidnight - startMidnight) / msPerDay) + 1;

    // If end time is exactly midnight, reduce by 1 day
    if (end.getHours() === 0 && end.getMinutes() === 0) {
      days--;
    }

    // Ensure at least 1 day
    days = Math.max(1, days);
  } else if (typeKey === '24 hours') {
    // Count 24-hour periods
    const durationMs = endDate - startDate;
    const durationHours = durationMs / (1000 * 60 * 60);
    days = Math.ceil(durationHours / 24);
  } else {
    throw new Error(`Unsupported charge type: ${bookType}`);
  }

  return days * parseFloat(fullDayCharge.amount || 0);
}

// ✅ Legacy function - kept for backward compatibility
function calculateFullDay(charges, startDate, endDate, bookType) {
  const typeKey = bookType.toLowerCase();

  // Find the charge by exact type match
  const fullDayCharge = charges.charges.find(c => 
    c.type && c.type.toLowerCase() === 'full day'
  );

  if (!fullDayCharge) {
    throw new Error(`Full day charge not found for type: ${bookType}`);
  }

  let days = 1;

  // Calculate based on fullday type
  if (typeKey === 'full day') {
    // Count unique calendar days (midnight to midnight)
    const start = new Date(startDate);
    const end = new Date(endDate);

    // Reset time to midnight for date comparison
    const startMidnight = new Date(start.getFullYear(), start.getMonth(), start.getDate());
    const endMidnight = new Date(end.getFullYear(), end.getMonth(), end.getDate());

    // Calculate days by finding the difference in days
    const msPerDay = 1000 * 60 * 60 * 24;
    days = Math.ceil((endMidnight - startMidnight) / msPerDay) + 1;

    // If end time is exactly midnight, reduce by 1 day
    if (end.getHours() === 0 && end.getMinutes() === 0) {
      days--;
    }

    // Ensure at least 1 day
    days = Math.max(1, days);
  } else if (typeKey === '24 hours') {
    // Count 24-hour periods
    const durationMs = endDate - startDate;
    const durationHours = durationMs / (1000 * 60 * 60);
    days = Math.ceil(durationHours / 24);
  } else {
    throw new Error(`Unsupported charge type: ${bookType}`);
  }

  return days * parseFloat(fullDayCharge.amount || 0);
}

// const { DateTime } = require('luxon');


const fetchtestAmount = async (req, res) => {
  try {
    console.log('🔍 Incoming request ID:', req.params.id);

    // Step 1: Retrieve booking (no need to populate vendorId for charges)
    const booking = await Booking.findById(req.params.id);

    if (!booking) {
      console.error('❌ Booking not found');
      return res.status(404).json({ error: 'Booking not found' });
    }

    console.log('📦 Booking:', booking);
    console.log('📌 Vehicle Type:', booking.vehicleType);
    console.log('📌 Book Type:', booking.bookType);
    console.log('📌 Status:', booking.status);

    // Vendor lookup (spaceid & fee caps)
    let vendor = null;
    if (booking.vendorId) {
      if (mongoose.Types.ObjectId.isValid(booking.vendorId)) {
        vendor = await vendorModel.findById(booking.vendorId);
      }
      if (!vendor) {
        vendor = await vendorModel.findOne({
          $or: [{ _id: booking.vendorId }, { vendorId: booking.vendorId }]
        });
      }
    }
    let spaceid = null;
    let spacearea = null;
    if (vendor && vendor.spaceid) {
      spaceid = vendor.spaceid;
      console.log('📍 Spaceid found:', spaceid);
      const vendorBySpaceId = await vendorModel.findOne({ spaceid: vendor.spaceid });
      if (vendorBySpaceId) {
        spacearea = vendorBySpaceId.address || vendorBySpaceId.landMark || null;
        console.log('📍 Spacearea found:', spacearea);
      }
    }

    const bStatus = (booking.status || '').toUpperCase();
    if (bStatus === 'COMPLETED' || bStatus === 'EXITED') {
      let finalAmt = parseFloat(booking.totalamout) || parseFloat(booking.amount) || 0;
      if (!isPassOrSubscription(booking) && vendor) {
        finalAmt = applyMaxCap(finalAmt, booking.vehicleType, vendor);
      }
      return res.json({
        success: true,
        payableAmount: finalAmt.toFixed(2),
        durationHours: 0,
        spaceid: spaceid || null,
        spacearea: spacearea || null,
      });
    }

    if (bStatus !== 'PARKED' && bStatus !== 'ACTIVE' && bStatus !== 'BOOKED') {
      return res.status(400).json({ error: 'Vehicle not in parked state' });
    }

    const pDate = booking.parkedDate || booking.parkingDate;
    const pTime = booking.parkedTime || booking.parkingTime;

    const parkedDateTimeLuxon = DateTime.fromFormat(
      `${pDate} ${pTime}`,
      'dd-MM-yyyy hh:mm a',
      { zone: 'Asia/Kolkata' }
    );

    let durationHours = 1;
    let parkedDateTime = new Date();
    const exitDateTime = DateTime.now().setZone('Asia/Kolkata').toJSDate();

    if (parkedDateTimeLuxon.isValid) {
      parkedDateTime = parkedDateTimeLuxon.toJSDate();
      if (exitDateTime >= parkedDateTime) {
        const durationMs = exitDateTime - parkedDateTime;
        durationHours = Math.max(1, Math.ceil(durationMs / (1000 * 60 * 60)));
      }
    }

    console.log('🧮 Duration (hours):', durationHours);

    // Fixed-duration pass (sts e.g. 12hr, 24hr): same base parking fee as at booking — no increase after window
    const stsTrim = (booking.sts || '').toString().trim();
    if (/^\d+hr$/i.test(stsTrim)) {
      const rawAmt = parseFloat(booking.amount) || 0;
      // Fixed pass amounts must never be capped by instant parking limits
      const fixedAmt = rawAmt;
      console.log(`📌 Fixed pass ${stsTrim}: payableAmount = ${fixedAmt}`);
      return res.json({
        success: true,
        payableAmount: fixedAmt.toFixed(2),
        durationHours,
        spaceid: spaceid || null,
        spacearea: spacearea || null,
      });
    }

    let chargesData = null;
    if (booking.allCharges && Array.isArray(booking.allCharges) && booking.allCharges.length > 0) {
      chargesData = {
        charges: booking.allCharges,
        vendorCharges: booking.vendorCharges || {}
      };
    } else {
      // Fallback for old bookings without allCharges:
      const pCharges = await Parkingcharges.findOne({
        $or: [
          { vendorid: vendor?.vendorId },
          { vendorid: booking.vendorId },
          { vendorid: vendor?._id }
        ]
      });
      if (pCharges && pCharges.charges && pCharges.charges.length > 0) {
        chargesData = {
          charges: pCharges.charges,
          vendorCharges: pCharges
        };
      } else {
        const rawAmt = parseFloat(booking.amount) || 0;
        const cappedAmt = !isPassOrSubscription(booking)
          ? applyMaxCap(rawAmt, booking.vehicleType, vendor)
          : rawAmt;
        return res.json({
          success: true,
          payableAmount: cappedAmt.toFixed(2),
          durationHours,
          spaceid: spaceid || null,
          spacearea: spacearea || null,
        });
      }
    }

    console.log('✅ Charges data prepared');

    // Step 7: Calculate amount
    let amount = 0;
    const bookTypeLower = (booking.bookType || '').toLowerCase();
    
    if (bookTypeLower === 'hourly') {
      amount = calculateHourlyFromBooking(chargesData, durationHours, booking.vehicleType);
    } else if (['weekly', '12 hours', '48 hours', '72 hours', '24 hours'].includes(bookTypeLower)) {
      amount = calculateDurationBasedAmount(chargesData, durationHours, booking.bookType, booking.vehicleType);
    } else {
      // Full-day calculation using booking data
      const fullDayType = getFullDayTypeFromBooking(booking, booking.vehicleType);
      amount = calculateFullDayFromBooking(chargesData, parkedDateTime, exitDateTime, fullDayType, booking.vehicleType);
    }

    // Apply vendor max cap ceiling ONLY for Instant Parking (passes and subscriptions are not capped)
    const cappedAmount = !isPassOrSubscription(booking)
      ? applyMaxCap(amount, booking.vehicleType, vendor)
      : amount;

    // Step 8: Return response with spaceid and spacearea
    return res.json({
      success: true,
      payableAmount: cappedAmount?.toFixed(2) ?? '0.00',
      durationHours,
      spaceid: spaceid || null,
      spacearea: spacearea || null
    });

  } catch (error) {
    console.error('🔥 Error occurred:', error);
    return res.status(500).json({ success: false, error: error.message });
  }
};

// ✅ Hourly calculation helper - works with booking.allCharges
function calculateHourlyFromBooking(chargesData, durationHours, vehicleType) {
  const filteredCharges = chargesData.charges.filter(
    c => c.category && c.category.toLowerCase() === vehicleType.toLowerCase()
  );

  let baseCharge = null;
  let baseChargeHours = 0;
  let additionalCharge = null;

  // Find base charge and additional charge
  for (let charge of filteredCharges) {
    const type = (charge.type || '').toLowerCase();

    if (type.includes('0 to')) {
      const match = type.match(/0 to (\d+) hours?/);
      if (match) {
        baseCharge = parseFloat(charge.amount || 0);
        baseChargeHours = parseInt(match[1]);
      }
    } else if (type.includes('additional')) {
      additionalCharge = {
        amount: parseFloat(charge.amount || 0),
        hours: extractHoursFromAdditional(type)
      };
    }
  }

  // If duration is within base period, return only base charge
  if (durationHours <= baseChargeHours) {
    return baseCharge || 0;
  }

  // If duration exceeds base period, calculate: base + additional
  let totalAmount = baseCharge || 0;
  
  if (additionalCharge) {
    const remainingHours = durationHours - baseChargeHours;
    const cycles = Math.ceil(remainingHours / additionalCharge.hours);
    totalAmount += additionalCharge.amount * cycles;
  }

  return totalAmount;
}

// ✅ Hourly calculation helper (legacy - kept for backward compatibility)
function calculateHourly(chargesData, durationHours, vehicleType) {
  const filteredCharges = chargesData.charges.filter(
    c => c.category && c.category.toLowerCase() === vehicleType.toLowerCase()
  );

  let baseCharge = null;
  let baseChargeHours = 0;
  let additionalCharge = null;

  // Find base charge and additional charge
  for (let charge of filteredCharges) {
    const type = (charge.type || '').toLowerCase();

    if (type.includes('0 to')) {
      const match = type.match(/0 to (\d+) hours?/);
      if (match) {
        baseCharge = parseFloat(charge.amount || 0);
        baseChargeHours = parseInt(match[1]);
      }
    } else if (type.includes('additional')) {
      additionalCharge = {
        amount: parseFloat(charge.amount || 0),
        hours: extractHoursFromAdditional(type)
      };
    }
  }

  // If duration is within base period, return only base charge
  if (durationHours <= baseChargeHours) {
    return baseCharge || 0;
  }

  // If duration exceeds base period, calculate: base + additional
  let totalAmount = baseCharge || 0;
  
  if (additionalCharge) {
    const remainingHours = durationHours - baseChargeHours;
    const cycles = Math.ceil(remainingHours / additionalCharge.hours);
    totalAmount += additionalCharge.amount * cycles;
  }

  return totalAmount;
}

// ✅ Helper to extract hour count from "Additional X hours"
function extractHoursFromAdditional(type) {
  const match = type.match(/additional (\d+) hours?/i);
  return match ? parseInt(match[1]) : 1;
}

const bulkAddVendorAmount = async (req, res) => {
  const { vendorId, incrementAmount } = req.body;

  if (!vendorId || incrementAmount === undefined) {
    return res.status(400).json({ message: "Vendor ID and increment amount are required" });
  }

  try {
    const increment = parseFloat(incrementAmount);
    if (isNaN(increment)) {
      return res.status(400).json({ message: "Invalid increment amount" });
    }

    const parkingCharges = await Parking.findOne({ vendorid: vendorId });
    if (!parkingCharges) {
      return res.status(404).json({ message: "Vendor charges not found" });
    }

    // Update individual charges
    parkingCharges.charges.forEach(charge => {
      const currentAmount = parseFloat(charge.amount || 0);
      charge.amount = (currentAmount + increment).toString();
    });

    // Update full day fields
    if (parkingCharges.fulldaycar) {
      parkingCharges.fulldaycar = (parseFloat(parkingCharges.fulldaycar) + increment).toString();
    }
    if (parkingCharges.fulldaybike) {
      parkingCharges.fulldaybike = (parseFloat(parkingCharges.fulldaybike) + increment).toString();
    }
    if (parkingCharges.fulldayothers) {
      parkingCharges.fulldayothers = (parseFloat(parkingCharges.fulldayothers) + increment).toString();
    }

    await parkingCharges.save();

    res.status(200).json({
      message: `Successfully added ${increment} to all charges for vendor ${vendorId}`,
      data: parkingCharges
    });
  } catch (error) {
    console.error("Error in bulkAddVendorAmount:", error);
    res.status(500).json({ message: "Error performing bulk update", error: error.message });
  }
};

const fetchVendorsWithCategorizedCharges = async (req, res) => {
  try {
    const vendors = await vendorModel.find();
    if (!vendors) {
      return res.status(404).json({ success: false, message: "No vendors found" });
    }

    const chargeMap = {
      A: "carTemporary",
      B: "carSchedule",
      C: "carFullDay",
      D: "carMonthly",
      E: "bikeInstant",
      F: "bikeSchedule",
      G: "bikeFullDay",
      H: "bikeMonthly",
      I: "othersInstant",
      J: "othersSchedule",
      K: "othersFullDay",
      L: "othersMonthly"
    };

    const results = [];

    for (const vendor of vendors) {
      const chargesDoc = await Parkingcharges.findOne({ vendorid: vendor.vendorId });

      const categorizedCharges = {};

      if (chargesDoc && chargesDoc.charges) {
        chargesDoc.charges.forEach((charge) => {
          const key = chargeMap[charge.chargeid];
          if (key) {
            categorizedCharges[key] = {
              type: charge.type,
              amount: charge.amount,
              category: charge.category,
            };
          }
        });
      }

      results.push({
        vendor: vendor,
        charges: categorizedCharges,
      });
    }

    return res.status(200).json({
      success: true,
      message: "Vendors with categorized charges fetched successfully",
      data: results,
    });

  } catch (error) {
    console.error("Error fetching vendors with charges:", error);
    return res.status(500).json({
      success: false,
      message: "Internal server error",
      error: error.message,
    });
  }
};

module.exports = {
  parkingCharges,
  updateExtraParkingDataCar,
  updateExtraParkingDataBike,
  updateExtraParkingDataOthers,
  getFullDayModes,
  getChargesbyId,
  fetchC,
  transformCharges,
  booktransformCharges,
  getChargesByCategoryAndType,
  Explorecharge,
  updateEnabledVehicles,
  getEnabledVehicles,
  updatelistv,
  fetchbookmonth,
  fetchbookamout,
  tested,
  fetchexit,
  fetchtestAmount,
  fetchVendorsWithCategorizedCharges,
  bulkAddVendorAmount
};