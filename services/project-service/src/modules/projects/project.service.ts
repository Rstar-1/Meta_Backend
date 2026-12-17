import mongoose from "mongoose";
import { DOMAIN_EVENTS, eventBus } from "../../../../../shared/events";
import { Project, PROJECT_TYPES, type ProjectType, User } from "../../../../../shared/models";
import {
  AppError,
  baseListFilter,
  bulkFilter,
  cache,
  CREATOR_POPULATE,
  emitRealtimeEvent,
  identifierFilter,
  isPermanent,
  loadProjectCredentials,
  logger,
  pagedResult,
  readBulkIds,
  readPagination,
  resolveUserObjectId,
  searchFilter,
  str,
  toBool,
  type Filter,
} from "../../../../../shared/utils";
import type { ProjectBody, ProjectListQuery } from "./project.types";
import { normalizeProjectType, parseSpecifications } from "./project.validation";

const emitProjectRealtime = (action: string, data: Record<string, unknown> = {}): void => {
  void emitRealtimeEvent({
    event: "realtime:update",
    entityType: "Project",
    action,
    broadcastAll: true,
    data,
  });
};

const FALLBACK_CREATOR_ID = "6b0137ed6c60bbb7f740d4c4";

const findProject = async (identifier: string) => {
  const project = await Project.findOne(identifierFilter(identifier));
  if (!project) throw AppError.notFound("Project not found");
  return project;
};

const resolveCreatorObjectId = async (creatorIdentifier?: unknown): Promise<mongoose.Types.ObjectId> => {
  const resolved = await resolveUserObjectId(creatorIdentifier);
  if (resolved) return new mongoose.Types.ObjectId(resolved);

  try {
    const fallbackUser = await User.findOne({ isDeleted: false }).select("_id").lean();
    if (fallbackUser?._id) return new mongoose.Types.ObjectId(String(fallbackUser._id));
  } catch {
    /* ignore lookup failure and use default ObjectId */
  }

  return new mongoose.Types.ObjectId(FALLBACK_CREATOR_ID);
};

export const createProject = async (data: ProjectBody, creatorIdentifier?: unknown) => {
  const title = str(data.title);
  if (!title) throw AppError.badRequest("Project title is required");

  const customId = str(data.id);
  const type = normalizeProjectType(data.type) ?? "pending";
  const specifications = parseSpecifications(data.specifications);
  const [existingId, createdBy] = await Promise.all([
    customId ? Project.exists({ id: customId }) : Promise.resolve(null),
    resolveCreatorObjectId(creatorIdentifier || data.createdBy || data.userId),
  ]);
  if (existingId) {
    throw AppError.conflict(`Project with ID ${customId} already exists`);
  }

  const project = await Project.create({
    ...(customId ? { id: customId } : {}),
    title,
    description: str(data.description),
    type,
    specifications,
    isActive: data.isActive !== undefined ? toBool(data.isActive) : true,
    isDeleted: false,
    createdBy,
  });

  await project.populate("createdBy", CREATOR_POPULATE);
  cache.invalidate("projects");
  cache.invalidate("projects_credentials");
  logger.info(`PROJECT_CREATED: ${project.title} (${project.id})`);
  eventBus.publish(DOMAIN_EVENTS.PROJECT_CREATED, {
    entityId: project.id,
    actorId: String(createdBy),
    metadata: { type: project.type },
  });
  emitProjectRealtime("created", { id: project.id, _id: String(project._id), type: project.type });
  return project;
};

export const getProjects = async (query: ProjectListQuery = {}) => {
  return cache.wrap(
    "projects",
    query as Record<string, unknown>,
    async () => {
      const filter: Filter = {
        ...baseListFilter(query),
        ...searchFilter(query.search, ["id", "title", "description", "type", "specifications.name"]),
      };

      const rawType = str(query.type).toLowerCase();
      if (rawType && rawType !== "all") {
        const normalizedType = normalizeProjectType(rawType);
        if (normalizedType) filter.type = normalizedType;
      }

      if (query.createdBy || query.userId) {
        const creatorObjId = await resolveUserObjectId(query.createdBy || query.userId);
        if (creatorObjId) filter.createdBy = new mongoose.Types.ObjectId(creatorObjId);
      }

      const paging = readPagination(query, 20, true);
      const [projectsList, total] = await Promise.all([
        Project.find(filter)
          .populate("createdBy", CREATOR_POPULATE)
          .sort({ createdAt: -1 })
          .skip(paging.skip)
          .limit(paging.limit)
          .lean(),
        Project.countDocuments(filter),
      ]);

      return pagedResult("projects", projectsList, total, paging);
    },
    60
  );
};

export const getProjectById = async (identifier: string) => {
  const project = await findProject(identifier);
  await project.populate("createdBy", CREATOR_POPULATE);
  return project;
};

export const updateProject = async (identifier: string, data: ProjectBody) => {
  const project = await findProject(identifier);

  const newId = str(data.id);
  if (newId && newId !== project.id) {
    if (await Project.exists({ id: newId, _id: { $ne: project._id } })) {
      throw AppError.conflict(`Project with ID ${newId} already exists`);
    }
    project.id = newId;
  }

  if (data.title !== undefined) project.title = str(data.title);
  if (data.description !== undefined) project.description = str(data.description);
  if (data.type !== undefined) {
    const normalizedType = normalizeProjectType(data.type);
    if (normalizedType) project.type = normalizedType;
  }
  if (data.specifications !== undefined) {
    project.set("specifications", parseSpecifications(data.specifications));
  }
  if (data.isActive !== undefined) project.isActive = toBool(data.isActive);
  if (data.isDeleted !== undefined) project.isDeleted = toBool(data.isDeleted);

  await project.save();
  await project.populate("createdBy", CREATOR_POPULATE);

  cache.invalidate("projects");
  cache.invalidate("projects_credentials");
  logger.info(`PROJECT_UPDATED: ${project.title} (${project.id})`);
  eventBus.publish(DOMAIN_EVENTS.PROJECT_UPDATED, {
    entityId: project.id,
    metadata: { type: project.type },
  });
  emitProjectRealtime("updated", { id: project.id, _id: String(project._id), type: project.type });
  return project;
};

export const deleteProject = async (identifier: string, permanent = false) => {
  const project = await findProject(identifier);

  cache.invalidate("projects");
  cache.invalidate("projects_credentials");
  if (permanent || project.isDeleted) {
    await Project.deleteOne({ _id: project._id });
    logger.info(`PROJECT_PERMANENTLY_DELETED: ${project.title} (${project.id})`);
    eventBus.publish(DOMAIN_EVENTS.PROJECT_DELETED, { entityId: project.id, metadata: { permanent: true } });
    emitProjectRealtime("deleted", { id: project.id, permanent: true });
    return { deleted: true, message: `Project ${project.title} permanently removed` };
  }

  project.isDeleted = true;
  await project.save();
  logger.info(`PROJECT_DELETED: ${project.title} (${project.id})`);
  eventBus.publish(DOMAIN_EVENTS.PROJECT_DELETED, { entityId: project.id, metadata: { permanent: false } });
  emitProjectRealtime("deleted", { id: project.id, permanent: false });
  return { deleted: true, message: `Project ${project.title} deleted successfully` };
};

export const bulkDeleteProjects = async (body: unknown) => {
  const ids = readBulkIds(body, "projectIds");
  const matched = await Project.find(bulkFilter(ids));
  if (matched.length === 0) throw AppError.notFound("No matching projects found");

  cache.invalidate("projects");
  cache.invalidate("projects_credentials");

  if (isPermanent(body)) {
    await Project.deleteMany({ _id: { $in: matched.map((p) => p._id) } });
    logger.info(`PROJECTS_PERMANENTLY_BULK_DELETED: ${matched.length}`);
    emitProjectRealtime("deleted", { count: matched.length, permanent: true });
    return {
      deleted: true,
      totalCount: matched.length,
      message: `${matched.length} project(s) permanently deleted`,
    };
  }

  const hardIds = matched.filter((p) => p.isDeleted).map((p) => p._id);
  const softIds = matched.filter((p) => !p.isDeleted).map((p) => p._id);
  await Promise.all([
    hardIds.length ? Project.deleteMany({ _id: { $in: hardIds } }) : Promise.resolve(),
    softIds.length ? Project.updateMany({ _id: { $in: softIds } }, { $set: { isDeleted: true } }) : Promise.resolve(),
  ]);

  logger.info(`PROJECTS_BULK_DELETED: ${softIds.length} soft, ${hardIds.length} permanent`);
  emitProjectRealtime("deleted", { count: matched.length, permanent: false });
  return {
    deleted: true,
    totalCount: matched.length,
    softDeletedCount: softIds.length,
    permanentlyDeletedCount: hardIds.length,
    message: `${matched.length} project(s) processed (${softIds.length} moved to trash, ${hardIds.length} permanently deleted)`,
  };
};

export const getProjectCredentialsByType = async (rawType: string, projectId?: string) => {
  const normalizedType = normalizeProjectType(rawType);
  if (!normalizedType) {
    throw AppError.badRequest(`Project type must be one of: ${PROJECT_TYPES.join(", ")}`);
  }

  return cache.wrap(
    "projects_credentials",
    { type: normalizedType, projectId: str(projectId) || "default" },
    async () => {
      const resolved = await loadProjectCredentials(normalizedType as ProjectType, projectId);
      return resolved ?? { type: normalizedType, specifications: [], specs: {} };
    },
    30
  );
};
