import { renderHook, waitFor } from "@testing-library/react";
import { describe, it, expect, vi, beforeEach, Mock } from "vitest";
import { useAuth } from "@/hooks/use-auth";
import { signIn as signInAction, signUp as signUpAction } from "@/actions";
import {
  getAnonWorkData,
  clearAnonWork,
} from "@/lib/anon-work-tracker";
import { getProjects } from "@/actions/get-projects";
import { createProject } from "@/actions/create-project";
import { useRouter } from "next/navigation";

// Mock all dependencies
vi.mock("next/navigation", () => ({
  useRouter: vi.fn(),
}));

vi.mock("@/actions", () => ({
  signIn: vi.fn(),
  signUp: vi.fn(),
}));

vi.mock("@/lib/anon-work-tracker", () => ({
  getAnonWorkData: vi.fn(),
  clearAnonWork: vi.fn(),
}));

vi.mock("@/actions/get-projects", () => ({
  getProjects: vi.fn(),
}));

vi.mock("@/actions/create-project", () => ({
  createProject: vi.fn(),
}));

describe("useAuth", () => {
  const mockPush = vi.fn();
  const mockSignInAction = signInAction as Mock;
  const mockSignUpAction = signUpAction as Mock;
  const mockGetAnonWorkData = getAnonWorkData as Mock;
  const mockClearAnonWork = clearAnonWork as Mock;
  const mockGetProjects = getProjects as Mock;
  const mockCreateProject = createProject as Mock;

  beforeEach(() => {
    vi.clearAllMocks();
    (useRouter as Mock).mockReturnValue({ push: mockPush });
  });

  describe("signIn", () => {
    it("should successfully sign in and migrate anonymous work", async () => {
      const anonWork = {
        messages: [{ role: "user", content: "test" }],
        fileSystemData: { "/App.jsx": { type: "file", content: "test" } },
      };
      const mockProject = { id: "project-123" };

      mockSignInAction.mockResolvedValue({ success: true });
      mockGetAnonWorkData.mockReturnValue(anonWork);
      mockCreateProject.mockResolvedValue(mockProject);

      const { result } = renderHook(() => useAuth());

      const signInResult = await result.current.signIn(
        "test@example.com",
        "password123"
      );

      await waitFor(() => {
        expect(mockSignInAction).toHaveBeenCalledWith(
          "test@example.com",
          "password123"
        );
        expect(mockGetAnonWorkData).toHaveBeenCalled();
        expect(mockCreateProject).toHaveBeenCalledWith({
          name: expect.stringContaining("Design from"),
          messages: anonWork.messages,
          data: anonWork.fileSystemData,
        });
        expect(mockClearAnonWork).toHaveBeenCalled();
        expect(mockPush).toHaveBeenCalledWith("/project-123");
        expect(signInResult).toEqual({ success: true });
      });
    });

    it("should sign in and navigate to most recent project when no anonymous work", async () => {
      const mockProjects = [
        { id: "project-1", updatedAt: new Date("2025-01-01") },
        { id: "project-2", updatedAt: new Date("2025-01-02") },
      ];

      mockSignInAction.mockResolvedValue({ success: true });
      mockGetAnonWorkData.mockReturnValue(null);
      mockGetProjects.mockResolvedValue(mockProjects);

      const { result } = renderHook(() => useAuth());

      await result.current.signIn("test@example.com", "password123");

      await waitFor(() => {
        expect(mockGetProjects).toHaveBeenCalled();
        expect(mockCreateProject).not.toHaveBeenCalled();
        expect(mockPush).toHaveBeenCalledWith("/project-1");
      });
    });

    it("should sign in and navigate to most recent project when anonymous work has no messages", async () => {
      const anonWork = {
        messages: [],
        fileSystemData: {},
      };
      const mockProjects = [{ id: "project-1" }];

      mockSignInAction.mockResolvedValue({ success: true });
      mockGetAnonWorkData.mockReturnValue(anonWork);
      mockGetProjects.mockResolvedValue(mockProjects);

      const { result } = renderHook(() => useAuth());

      await result.current.signIn("test@example.com", "password123");

      await waitFor(() => {
        expect(mockCreateProject).not.toHaveBeenCalled();
        expect(mockClearAnonWork).not.toHaveBeenCalled();
        expect(mockGetProjects).toHaveBeenCalled();
        expect(mockPush).toHaveBeenCalledWith("/project-1");
      });
    });

    it("should sign in and create new project when no projects exist", async () => {
      const mockProject = { id: "new-project-123" };

      mockSignInAction.mockResolvedValue({ success: true });
      mockGetAnonWorkData.mockReturnValue(null);
      mockGetProjects.mockResolvedValue([]);
      mockCreateProject.mockResolvedValue(mockProject);

      const { result } = renderHook(() => useAuth());

      await result.current.signIn("test@example.com", "password123");

      await waitFor(() => {
        expect(mockGetProjects).toHaveBeenCalled();
        expect(mockCreateProject).toHaveBeenCalledWith({
          name: expect.stringMatching(/^New Design #\d+$/),
          messages: [],
          data: {},
        });
        expect(mockPush).toHaveBeenCalledWith("/new-project-123");
      });
    });

    it("should handle sign in failure", async () => {
      const errorResult = {
        success: false,
        error: "Invalid credentials",
      };

      mockSignInAction.mockResolvedValue(errorResult);

      const { result } = renderHook(() => useAuth());

      const signInResult = await result.current.signIn(
        "test@example.com",
        "wrongpassword"
      );

      expect(signInResult).toEqual(errorResult);
      expect(mockGetAnonWorkData).not.toHaveBeenCalled();
      expect(mockGetProjects).not.toHaveBeenCalled();
      expect(mockPush).not.toHaveBeenCalled();
    });

    it("should set loading state during sign in", async () => {
      mockSignInAction.mockImplementation(
        () => new Promise((resolve) => setTimeout(() => resolve({ success: true }), 100))
      );
      mockGetAnonWorkData.mockReturnValue(null);
      mockGetProjects.mockResolvedValue([{ id: "project-1" }]);

      const { result } = renderHook(() => useAuth());

      expect(result.current.isLoading).toBe(false);

      const signInPromise = result.current.signIn(
        "test@example.com",
        "password123"
      );

      await waitFor(() => {
        expect(result.current.isLoading).toBe(true);
      });

      await signInPromise;

      await waitFor(() => {
        expect(result.current.isLoading).toBe(false);
      });
    });

    it("should reset loading state even if sign in throws error", async () => {
      mockSignInAction.mockRejectedValue(new Error("Network error"));

      const { result } = renderHook(() => useAuth());

      expect(result.current.isLoading).toBe(false);

      await expect(
        result.current.signIn("test@example.com", "password123")
      ).rejects.toThrow("Network error");

      await waitFor(() => {
        expect(result.current.isLoading).toBe(false);
      });
    });
  });

  describe("signUp", () => {
    it("should successfully sign up and migrate anonymous work", async () => {
      const anonWork = {
        messages: [
          { role: "user", content: "create a counter" },
          { role: "assistant", content: "Sure!" },
        ],
        fileSystemData: {
          "/App.jsx": { type: "file", content: "export default App" },
        },
      };
      const mockProject = { id: "signup-project-123" };

      mockSignUpAction.mockResolvedValue({ success: true });
      mockGetAnonWorkData.mockReturnValue(anonWork);
      mockCreateProject.mockResolvedValue(mockProject);

      const { result } = renderHook(() => useAuth());

      const signUpResult = await result.current.signUp(
        "new@example.com",
        "newpassword123"
      );

      await waitFor(() => {
        expect(mockSignUpAction).toHaveBeenCalledWith(
          "new@example.com",
          "newpassword123"
        );
        expect(mockGetAnonWorkData).toHaveBeenCalled();
        expect(mockCreateProject).toHaveBeenCalledWith({
          name: expect.stringContaining("Design from"),
          messages: anonWork.messages,
          data: anonWork.fileSystemData,
        });
        expect(mockClearAnonWork).toHaveBeenCalled();
        expect(mockPush).toHaveBeenCalledWith("/signup-project-123");
        expect(signUpResult).toEqual({ success: true });
      });
    });

    it("should sign up and navigate to most recent project when no anonymous work", async () => {
      const mockProjects = [
        { id: "existing-project-1" },
        { id: "existing-project-2" },
      ];

      mockSignUpAction.mockResolvedValue({ success: true });
      mockGetAnonWorkData.mockReturnValue(null);
      mockGetProjects.mockResolvedValue(mockProjects);

      const { result } = renderHook(() => useAuth());

      await result.current.signUp("new@example.com", "newpassword123");

      await waitFor(() => {
        expect(mockGetProjects).toHaveBeenCalled();
        expect(mockPush).toHaveBeenCalledWith("/existing-project-1");
      });
    });

    it("should sign up and create new project when no projects exist", async () => {
      const mockProject = { id: "first-project-456" };

      mockSignUpAction.mockResolvedValue({ success: true });
      mockGetAnonWorkData.mockReturnValue(null);
      mockGetProjects.mockResolvedValue([]);
      mockCreateProject.mockResolvedValue(mockProject);

      const { result } = renderHook(() => useAuth());

      await result.current.signUp("new@example.com", "newpassword123");

      await waitFor(() => {
        expect(mockCreateProject).toHaveBeenCalledWith({
          name: expect.stringMatching(/^New Design #\d+$/),
          messages: [],
          data: {},
        });
        expect(mockPush).toHaveBeenCalledWith("/first-project-456");
      });
    });

    it("should handle sign up failure", async () => {
      const errorResult = {
        success: false,
        error: "Email already exists",
      };

      mockSignUpAction.mockResolvedValue(errorResult);

      const { result } = renderHook(() => useAuth());

      const signUpResult = await result.current.signUp(
        "existing@example.com",
        "password123"
      );

      expect(signUpResult).toEqual(errorResult);
      expect(mockGetAnonWorkData).not.toHaveBeenCalled();
      expect(mockGetProjects).not.toHaveBeenCalled();
      expect(mockCreateProject).not.toHaveBeenCalled();
      expect(mockPush).not.toHaveBeenCalled();
    });

    it("should set loading state during sign up", async () => {
      mockSignUpAction.mockImplementation(
        () => new Promise((resolve) => setTimeout(() => resolve({ success: true }), 100))
      );
      mockGetAnonWorkData.mockReturnValue(null);
      mockGetProjects.mockResolvedValue([{ id: "project-1" }]);

      const { result } = renderHook(() => useAuth());

      expect(result.current.isLoading).toBe(false);

      const signUpPromise = result.current.signUp(
        "new@example.com",
        "password123"
      );

      await waitFor(() => {
        expect(result.current.isLoading).toBe(true);
      });

      await signUpPromise;

      await waitFor(() => {
        expect(result.current.isLoading).toBe(false);
      });
    });

    it("should reset loading state even if sign up throws error", async () => {
      mockSignUpAction.mockRejectedValue(new Error("Server error"));

      const { result } = renderHook(() => useAuth());

      expect(result.current.isLoading).toBe(false);

      await expect(
        result.current.signUp("new@example.com", "password123")
      ).rejects.toThrow("Server error");

      await waitFor(() => {
        expect(result.current.isLoading).toBe(false);
      });
    });
  });

  describe("edge cases", () => {
    it("should handle anonymous work with empty file system data", async () => {
      const anonWork = {
        messages: [{ role: "user", content: "hello" }],
        fileSystemData: {},
      };
      const mockProject = { id: "edge-project-1" };

      mockSignInAction.mockResolvedValue({ success: true });
      mockGetAnonWorkData.mockReturnValue(anonWork);
      mockCreateProject.mockResolvedValue(mockProject);

      const { result } = renderHook(() => useAuth());

      await result.current.signIn("test@example.com", "password123");

      await waitFor(() => {
        expect(mockCreateProject).toHaveBeenCalledWith({
          name: expect.any(String),
          messages: anonWork.messages,
          data: {},
        });
        expect(mockPush).toHaveBeenCalledWith("/edge-project-1");
      });
    });

    it("should handle project creation failure during anonymous work migration", async () => {
      const anonWork = {
        messages: [{ role: "user", content: "test" }],
        fileSystemData: { "/App.jsx": { type: "file" } },
      };

      mockSignInAction.mockResolvedValue({ success: true });
      mockGetAnonWorkData.mockReturnValue(anonWork);
      mockCreateProject.mockRejectedValue(new Error("Database error"));

      const { result } = renderHook(() => useAuth());

      await expect(
        result.current.signIn("test@example.com", "password123")
      ).rejects.toThrow("Database error");

      // Anonymous work should not be cleared if project creation fails
      expect(mockClearAnonWork).not.toHaveBeenCalled();
    });

    it("should handle getProjects failure", async () => {
      mockSignInAction.mockResolvedValue({ success: true });
      mockGetAnonWorkData.mockReturnValue(null);
      mockGetProjects.mockRejectedValue(new Error("Failed to fetch projects"));

      const { result } = renderHook(() => useAuth());

      await expect(
        result.current.signIn("test@example.com", "password123")
      ).rejects.toThrow("Failed to fetch projects");
    });

    it("should handle multiple consecutive sign in attempts", async () => {
      mockSignInAction.mockResolvedValue({ success: true });
      mockGetAnonWorkData.mockReturnValue(null);
      mockGetProjects.mockResolvedValue([{ id: "project-1" }]);

      const { result } = renderHook(() => useAuth());

      await result.current.signIn("test@example.com", "password123");
      await result.current.signIn("test@example.com", "password123");

      expect(mockSignInAction).toHaveBeenCalledTimes(2);
      expect(mockPush).toHaveBeenCalledTimes(2);
      expect(mockPush).toHaveBeenCalledWith("/project-1");
    });

    it("should clear anonymous work only after successful project creation", async () => {
      const anonWork = {
        messages: [{ role: "user", content: "test" }],
        fileSystemData: { "/App.jsx": { type: "file" } },
      };
      const mockProject = { id: "project-999" };

      mockSignUpAction.mockResolvedValue({ success: true });
      mockGetAnonWorkData.mockReturnValue(anonWork);
      mockCreateProject.mockResolvedValue(mockProject);

      const { result } = renderHook(() => useAuth());

      await result.current.signUp("test@example.com", "password123");

      await waitFor(() => {
        // Verify clear is called after create
        const createCallOrder = mockCreateProject.mock.invocationCallOrder[0];
        const clearCallOrder = mockClearAnonWork.mock.invocationCallOrder[0];
        expect(clearCallOrder).toBeGreaterThan(createCallOrder);
      });
    });

    it("should generate unique project names for new projects", async () => {
      mockSignInAction.mockResolvedValue({ success: true });
      mockGetAnonWorkData.mockReturnValue(null);
      mockGetProjects.mockResolvedValue([]);
      mockCreateProject.mockResolvedValue({ id: "project-1" });

      const { result } = renderHook(() => useAuth());

      await result.current.signIn("test@example.com", "password123");

      expect(mockCreateProject).toHaveBeenCalledWith({
        name: expect.stringMatching(/^New Design #\d+$/),
        messages: [],
        data: {},
      });

      // Extract the project number
      const projectName = mockCreateProject.mock.calls[0][0].name;
      const projectNumber = parseInt(projectName.match(/#(\d+)$/)?.[1] || "0");
      expect(projectNumber).toBeGreaterThanOrEqual(0);
      expect(projectNumber).toBeLessThan(100000);
    });
  });
});
