import { ContractQueryFilters } from "../../types/models/Contract";

export function validateContractQueryFilters(contractQueryFilters: ContractQueryFilters): string[]{
  const errors: string[] = [];

  if (contractQueryFilters.page && contractQueryFilters.page < 1) {
    errors.push("Page must be greater than or equal to 1");
  }

  if (contractQueryFilters.offset && contractQueryFilters.offset < 0) {
    errors.push("Offset must be greater than or equal to 0");
  }

  if (contractQueryFilters.limit && contractQueryFilters.limit < 1) {
    errors.push("Limit must be greater that or equal to 1");
  }

  if (contractQueryFilters.sort && !["firstName", "lastName", "username", "email"].includes(contractQueryFilters.sort)) {
    errors.push("Invalid sort field. Please use one of the following: firstName, lastName, username, email");
  }

  if (contractQueryFilters.order && !["asc", "desc"].includes(contractQueryFilters.order)) {
    errors.push("Invalid order value. Please use 'asc' or 'desc'");
  }

  for (const key of ['search', 'service', 'version', 'plan', 'addOn'] as const) {
    const value = contractQueryFilters[key];
    if (value !== undefined && (typeof value !== 'string' || value.length > 256 || value.includes('\0'))) {
      errors.push(`${key} must be a single string of up to 256 characters`);
    }
  }
  if (contractQueryFilters.status !== undefined && !['active', 'inactive'].includes(contractQueryFilters.status)) {
    errors.push("Invalid status. Please use 'active' or 'inactive'");
  }

  return errors;
}