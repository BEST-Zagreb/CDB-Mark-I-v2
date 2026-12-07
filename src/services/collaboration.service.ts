import axios from "axios";
import {
  Collaboration,
  CollaborationFormData,
  BulkCollaborationFormData,
  CopyCollaborationFormData,
  CopyCollaborationResponse,
} from "@/types/collaboration";
import { User } from "@/types/user";

const API_BASE = "/api/collaborations";

export const collaborationService = {
  // Get all collaborations with optional project filter
  async getAll(projectId?: number): Promise<Collaboration[]> {
    const params = projectId ? { project_id: projectId } : {};
    const response = await axios.get(API_BASE, { params });
    return response.data;
  },

  // Get collaboration by ID
  async getById(id: number): Promise<Collaboration> {
    const response = await axios.get(`${API_BASE}/${id}`);
    return response.data;
  },

  // Create new collaboration
  async create(data: CollaborationFormData): Promise<Collaboration> {
    const response = await axios.post(API_BASE, data);
    return response.data;
  },

  // Update existing collaboration
  async update(
    id: number,
    data: CollaborationFormData
  ): Promise<Collaboration> {
    const response = await axios.put(`${API_BASE}/${id}`, data);
    return response.data;
  },

  // Delete collaboration
  async delete(id: number): Promise<void> {
    await axios.delete(`${API_BASE}/${id}`);
  },

  // Get collaborations for a specific project
  async getByProject(projectId: number): Promise<Collaboration[]> {
    const params = { project_id: projectId };
    const response = await axios.get(API_BASE, { params });
    return response.data;
  },

  // Get collaborations for a specific company
  async getByCompany(companyId: number): Promise<Collaboration[]> {
    const params = { company_id: companyId };
    const response = await axios.get(API_BASE, { params });
    return response.data;
  },

  // Get collaborations for a specific responsible person
  async getByResponsible(responsible: string): Promise<Collaboration[]> {
    const params = { responsible };
    const response = await axios.get(API_BASE, { params });
    return response.data;
  },

  // Get all unique responsible persons
  async getResponsiblePersons(): Promise<User[]> {
    const response = await axios.get(`${API_BASE}/responsible`);
    return response.data;
  },

  // Create multiple collaborations at once
  async createBulk(data: BulkCollaborationFormData): Promise<{
    collaborations: Collaboration[];
    skippedCompanies?: string[];
    message?: string;
  }> {
    const response = await axios.post(`${API_BASE}/bulk`, data);
    return response.data;
  },

  // Copy collaborations from one project to another
  async copy(
    data: CopyCollaborationFormData & { sourceProjectId: number }
  ): Promise<CopyCollaborationResponse> {
    const response = await axios.post(`${API_BASE}/copy`, data);
    return response.data;
  },

  // Bulk update collaborations in a project
  async bulkUpdate(input: {
    projectId: number;
    ids: number[];
    set?: {
      responsible?: string | null;
      priority?: "Low" | "Medium" | "High";
      successful?: boolean | null;
      contacted?: boolean;
      letter?: boolean;
      meeting?: boolean | null;
      comment?: string | null;
    };
    appendComment?: string;
  }): Promise<{ updatedCount: number; missingIds: number[] }> {
    const response = await axios.put(`${API_BASE}/bulk`, input);
    return response.data;
  },

  // Bulk delete collaborations in a project
  async bulkDelete(input: {
    projectId: number;
    ids: number[];
  }): Promise<{ deletedCount: number; missingIds: number[] }> {
    const response = await axios.delete(`${API_BASE}/bulk`, { data: input });
    return response.data;
  },
};
