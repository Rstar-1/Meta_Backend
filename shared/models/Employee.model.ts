import { Schema, model, type InferSchemaType } from "mongoose";
import { aliasVirtual, applySequentialId, withVirtuals } from "../utils/helpers";

const employeeSchema = new Schema(
  {
    id: { type: String, required: true, unique: true, trim: true }, // EMP-001
    employeeName: { type: String, required: true, trim: true },
    email: { type: String, default: "", trim: true, lowercase: true },
    mobile: { type: String, default: "", trim: true },
    companyId: { type: Schema.Types.ObjectId, ref: "Company", default: null },
    department: { type: String, default: "", trim: true },
    designation: { type: String, default: "", trim: true },
    salary: { type: Number, default: 0, min: 0 },
    joiningDate: { type: Date, default: null },
    joiningTime: { type: String, default: "", trim: true },
    image: { type: String, default: "" },
    isActive: { type: Boolean, default: true },
    isDeleted: { type: Boolean, default: false },
    createdBy: { type: Schema.Types.ObjectId, ref: "User", default: null },
    hrBy: { type: Schema.Types.ObjectId, ref: "User", default: null },
  },
  withVirtuals
);

aliasVirtual(employeeSchema, "name", "employeeName");
aliasVirtual(employeeSchema, "fullname", "employeeName");
aliasVirtual(employeeSchema, "HrBy", "hrBy");
applySequentialId(employeeSchema, "EMP", "employees");

export const Employee = model("Employee", employeeSchema, "employees");
export type IEmployee = InferSchemaType<typeof employeeSchema>;
