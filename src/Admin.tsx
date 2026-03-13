import React, { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Users, Activity, LogOut, ShieldAlert, Clock, Image as ImageIcon, BarChart3, MessageSquare } from 'lucide-react';

export function AdminDashboard() {
  const [stats, setStats] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const navigate = useNavigate();

  useEffect(() => {
    const fetchStats = async (isInitial = false) => {
      const sessionId = localStorage.getItem('sessionId');
      if (!sessionId) {
        navigate('/login');
        return;
      }

      try {
        const res = await fetch('/api/admin/stats', {
          headers: { 'x-session-id': sessionId }
        });
        const data = await res.json();
        
        if (data.error) {
          setError(data.error);
          if (data.error === 'Unauthorized') navigate('/login');
          else if (data.error === 'Forbidden') navigate('/');
        } else {
          setStats(data);
        }
      } catch (err) {
        if (isInitial) setError('Failed to fetch stats');
      } finally {
        if (isInitial) setLoading(false);
      }
    };

    fetchStats(true);
    const interval = setInterval(() => fetchStats(false), 5000);
    return () => clearInterval(interval);
  }, [navigate]);

  const handleLogout = async () => {
    const sessionId = localStorage.getItem('sessionId');
    if (sessionId) {
      await fetch('/api/auth/logout', {
        method: 'POST',
        headers: { 'x-session-id': sessionId }
      });
      localStorage.removeItem('sessionId');
    }
    navigate('/login');
  };

  const handleTerminate = async (targetSessionId: string) => {
    const sessionId = localStorage.getItem('sessionId');
    if (!sessionId) return;

    try {
      const res = await fetch('/api/admin/terminate', {
        method: 'POST',
        headers: { 
          'Content-Type': 'application/json',
          'x-session-id': sessionId 
        },
        body: JSON.stringify({ targetSessionId })
      });
      const data = await res.json();
      if (data.success) {
        // Refresh stats immediately
        const resStats = await fetch('/api/admin/stats', {
          headers: { 'x-session-id': sessionId }
        });
        const newData = await resStats.json();
        setStats(newData);
      }
    } catch (err) {
      console.error('Failed to terminate session', err);
    }
  };

  if (loading) {
    return (
      <div className="min-h-screen bg-white dark:bg-zinc-950 flex items-center justify-center transition-colors duration-300">
        <div className="w-8 h-8 border-4 border-indigo-500/30 border-t-indigo-500 rounded-full animate-spin" />
      </div>
    );
  }

  if (error) {
    return (
      <div className="min-h-screen bg-white dark:bg-zinc-950 text-zinc-900 dark:text-zinc-100 flex items-center justify-center flex-col gap-4 transition-colors duration-300">
        <ShieldAlert className="w-12 h-12 text-red-500" />
        <h1 className="text-xl font-semibold">Access Denied</h1>
        <p className="text-zinc-500 dark:text-zinc-400">{error}</p>
        <button onClick={() => navigate('/')} className="px-4 py-2 bg-zinc-100 dark:bg-zinc-800 hover:bg-zinc-200 dark:hover:bg-zinc-700 rounded-lg transition-colors">Return Home</button>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-white dark:bg-zinc-950 text-zinc-900 dark:text-zinc-100 font-sans p-4 md:p-8 transition-colors duration-300">
      <div className="max-w-6xl mx-auto space-y-8">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="p-2 bg-indigo-500/10 rounded-xl">
              <ShieldAlert className="w-6 h-6 text-indigo-600 dark:text-indigo-400" />
            </div>
            <h1 className="text-2xl font-semibold tracking-tight">Admin Dashboard</h1>
          </div>
          <div className="flex items-center gap-3">
            <button onClick={() => navigate('/')} className="flex items-center gap-2 px-4 py-2 bg-indigo-600 hover:bg-indigo-500 text-white rounded-xl text-sm font-medium transition-colors shadow-sm">
              Back to App
            </button>
            <button onClick={handleLogout} className="flex items-center gap-2 px-4 py-2 bg-zinc-50 dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 hover:bg-zinc-100 dark:hover:bg-zinc-800 rounded-xl text-sm font-medium transition-colors shadow-sm">
              <LogOut className="w-4 h-4" />
              Sign Out
            </button>
          </div>
        </div>

        {/* Overview Stats */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
          <div className="bg-zinc-50 dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-2xl p-6 flex items-start gap-4 shadow-lg">
            <div className="p-3 bg-indigo-500/10 rounded-xl">
              <Users className="w-6 h-6 text-indigo-600 dark:text-indigo-400" />
            </div>
            <div>
              <p className="text-sm font-medium text-zinc-500 dark:text-zinc-400 mb-1">Total Users</p>
              <p className="text-3xl font-semibold tracking-tight text-zinc-900 dark:text-white">
                {stats?.users?.length || 0}
              </p>
            </div>
          </div>
          <div className="bg-zinc-50 dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-2xl p-6 flex items-start gap-4 shadow-lg">
            <div className="p-3 bg-emerald-500/10 rounded-xl">
              <Activity className="w-6 h-6 text-emerald-600 dark:text-emerald-400" />
            </div>
            <div>
              <p className="text-sm font-medium text-zinc-500 dark:text-zinc-400 mb-1">Active Sessions</p>
              <p className="text-3xl font-semibold tracking-tight text-zinc-900 dark:text-white">
                {stats?.sessions?.length || 0}
              </p>
            </div>
          </div>
          <div className="bg-zinc-50 dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-2xl p-6 flex items-start gap-4 shadow-lg">
            <div className="p-3 bg-blue-500/10 rounded-xl">
              <ImageIcon className="w-6 h-6 text-blue-600 dark:text-blue-400" />
            </div>
            <div>
              <p className="text-sm font-medium text-zinc-500 dark:text-zinc-400 mb-1">Images Processed</p>
              <p className="text-3xl font-semibold tracking-tight text-zinc-900 dark:text-white">
                {stats?.analytics?.images_processed?.toLocaleString() || 0}
              </p>
            </div>
          </div>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-8">
          {/* Users List */}
          <div className="bg-zinc-50 dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-2xl overflow-hidden flex flex-col h-[500px] shadow-lg">
            <div className="p-6 border-b border-zinc-200 dark:border-zinc-800 flex items-center justify-between shrink-0">
              <h2 className="text-lg font-medium flex items-center gap-2">
                <Users className="w-5 h-5 text-zinc-500 dark:text-zinc-400" />
                Registered Users
              </h2>
            </div>
            <div className="overflow-y-auto flex-1 p-0">
              <table className="w-full text-left text-sm">
                <thead className="bg-zinc-100 dark:bg-zinc-950/50 text-zinc-500 dark:text-zinc-400 sticky top-0">
                  <tr>
                    <th className="px-6 py-3 font-medium">Username</th>
                    <th className="px-6 py-3 font-medium">Role</th>
                    <th className="px-6 py-3 font-medium text-right">Images</th>
                    <th className="px-6 py-3 font-medium">Joined</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-zinc-200 dark:divide-zinc-800/50">
                  {stats?.users?.map((u: any) => (
                    <tr key={u.id} className="hover:bg-zinc-100 dark:hover:bg-zinc-800/20 transition-colors">
                      <td className="px-6 py-4 font-medium text-zinc-800 dark:text-zinc-200">{u.username}</td>
                      <td className="px-6 py-4">
                        <span className={`px-2 py-1 rounded-full text-xs font-medium ${u.role === 'admin' ? 'bg-indigo-500/10 text-indigo-600 dark:text-indigo-400' : 'bg-zinc-200 dark:bg-zinc-800 text-zinc-600 dark:text-zinc-400'}`}>
                          {u.role}
                        </span>
                      </td>
                      <td className="px-6 py-4 text-right font-mono text-zinc-600 dark:text-zinc-400">{u.images_processed || 0}</td>
                      <td className="px-6 py-4 text-zinc-500 dark:text-zinc-500">{new Date(u.created_at).toLocaleDateString()}</td>
                    </tr>
                  ))}
                  {(!stats?.users || stats.users.length === 0) && (
                    <tr>
                      <td colSpan={4} className="px-6 py-8 text-center text-zinc-500">No users found</td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>

          {/* Sessions List */}
          <div className="bg-zinc-50 dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-2xl overflow-hidden flex flex-col h-[500px] shadow-lg">
            <div className="p-6 border-b border-zinc-200 dark:border-zinc-800 flex items-center justify-between shrink-0">
              <h2 className="text-lg font-medium flex items-center gap-2">
                <Clock className="w-5 h-5 text-zinc-500 dark:text-zinc-400" />
                Active Sessions
              </h2>
            </div>
            <div className="overflow-y-auto flex-1 p-0">
              <table className="w-full text-left text-sm">
                <thead className="bg-zinc-100 dark:bg-zinc-950/50 text-zinc-500 dark:text-zinc-400 sticky top-0">
                  <tr>
                    <th className="px-6 py-3 font-medium">User / Type</th>
                    <th className="px-6 py-3 font-medium">Device</th>
                    <th className="px-6 py-3 font-medium text-right">Images</th>
                    <th className="px-6 py-3 font-medium">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-zinc-200 dark:divide-zinc-800/50">
                  {stats?.sessions?.map((s: any) => (
                    <tr key={s.id} className={`hover:bg-zinc-100 dark:hover:bg-zinc-800/20 transition-colors ${s.is_terminated ? 'opacity-50 grayscale' : ''}`}>
                      <td className="px-6 py-4">
                        <div className="flex flex-col gap-1">
                          {s.is_guest ? (
                            <span className="px-2 py-1 bg-zinc-200 dark:bg-zinc-800 text-zinc-600 dark:text-zinc-400 rounded-full text-xs font-medium flex items-center gap-1 w-fit">
                              Guest
                            </span>
                          ) : (
                            <span className="font-medium text-zinc-800 dark:text-zinc-200 flex items-center gap-2">
                              <div className="w-2 h-2 rounded-full bg-emerald-500"></div>
                              {s.username}
                            </span>
                          )}
                          <span className="text-[10px] text-zinc-400 font-mono">{s.id.slice(0, 8)}...</span>
                        </div>
                      </td>
                      <td className="px-6 py-4 text-zinc-500 dark:text-zinc-400">
                        <div className="flex flex-col gap-1">
                          <span className="truncate max-w-[120px] block text-xs" title={s.device_type}>
                            {s.device_type || 'Unknown'}
                          </span>
                          <span className="text-[10px] opacity-70">{s.location || 'Unknown'}</span>
                        </div>
                      </td>
                      <td className="px-6 py-4 text-right font-mono text-zinc-600 dark:text-zinc-400">{s.images_processed || 0}</td>
                      <td className="px-6 py-4">
                        {s.is_terminated ? (
                          <span className="text-xs text-red-500 font-medium">Terminated</span>
                        ) : (
                          <button 
                            onClick={() => handleTerminate(s.id)}
                            className="text-xs text-red-600 hover:text-red-700 dark:text-red-400 dark:hover:text-red-300 font-medium underline underline-offset-4"
                          >
                            Terminate
                          </button>
                        )}
                      </td>
                    </tr>
                  ))}
                  {(!stats?.sessions || stats.sessions.length === 0) && (
                    <tr>
                      <td colSpan={4} className="px-6 py-8 text-center text-zinc-500">No active sessions</td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>

        {/* Feedback List */}
        <div className="bg-zinc-50 dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-2xl overflow-hidden flex flex-col shadow-lg mt-8">
          <div className="p-6 border-b border-zinc-200 dark:border-zinc-800 flex items-center justify-between shrink-0">
            <h2 className="text-lg font-medium flex items-center gap-2">
              <MessageSquare className="w-5 h-5 text-zinc-500 dark:text-zinc-400" />
              User Feedback
            </h2>
          </div>
          <div className="overflow-y-auto max-h-[500px] p-0">
            <table className="w-full text-left text-sm">
              <thead className="bg-zinc-100 dark:bg-zinc-950/50 text-zinc-500 dark:text-zinc-400 sticky top-0">
                <tr>
                  <th className="px-6 py-3 font-medium w-1/4">User</th>
                  <th className="px-6 py-3 font-medium w-1/2">Message</th>
                  <th className="px-6 py-3 font-medium w-1/4">Date</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-zinc-200 dark:divide-zinc-800/50">
                {stats?.feedback?.map((f: any) => (
                  <tr key={f.id} className="hover:bg-zinc-100 dark:hover:bg-zinc-800/20 transition-colors">
                    <td className="px-6 py-4">
                      <div className="flex flex-col gap-1">
                        {f.is_guest ? (
                          <span className="px-2 py-1 bg-zinc-200 dark:bg-zinc-800 text-zinc-600 dark:text-zinc-400 rounded-full text-xs font-medium flex items-center gap-1 w-fit">
                            Guest
                          </span>
                        ) : (
                          <span className="font-medium text-zinc-800 dark:text-zinc-200 flex items-center gap-2">
                            {f.username || 'Unknown User'}
                          </span>
                        )}
                      </div>
                    </td>
                    <td className="px-6 py-4 text-zinc-700 dark:text-zinc-300 whitespace-pre-wrap">{f.message}</td>
                    <td className="px-6 py-4 text-zinc-500 dark:text-zinc-500">{new Date(f.created_at).toLocaleString()}</td>
                  </tr>
                ))}
                {(!stats?.feedback || stats.feedback.length === 0) && (
                  <tr>
                    <td colSpan={3} className="px-6 py-8 text-center text-zinc-500">No feedback received yet</td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </div>
  );
}
