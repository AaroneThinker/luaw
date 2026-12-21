-- Savers are open to every Admin, so there are no assignments: the
-- agent_assignments table (never used by the app) goes.

-- DropForeignKey
ALTER TABLE `agent_assignments` DROP FOREIGN KEY `agent_assignments_agentId_fkey`;

-- DropForeignKey
ALTER TABLE `agent_assignments` DROP FOREIGN KEY `agent_assignments_saverId_fkey`;

-- DropTable
DROP TABLE `agent_assignments`;

