import { Link } from "react-router-dom";
import Modal from "../common/Modal";
import CallDuration from "./CallDuration";
import CallOutcomeBadge from "./CallOutcomeBadge";
import CallStatusBadge from "./CallStatusBadge";

export default function CallDetailsModal({ isOpen, call, onClose }) {
    return (
        <Modal
            isOpen={isOpen && Boolean(call)}
            title={call ? `Call ${call.callNumber}` : "Call Details"}
            subtitle={call?.startedAt ? `Started: ${new Date(call.startedAt).toLocaleString()}` : ""}
            onClose={onClose}
        >
            {call && (
                <div className="mc-detail-wrapper">
                    <dl className="mc-detail-list">
                        <div>
                            <dt>Direction</dt>
                            <dd>{call.direction}</dd>
                        </div>
                        <div>
                            <dt>Phone Number</dt>
                            <dd>{call.phoneNumber}</dd>
                        </div>
                        <div>
                            <dt>Status</dt>
                            <dd>
                                <CallStatusBadge status={call.status} />
                            </dd>
                        </div>
                        <div>
                            <dt>Outcome</dt>
                            <dd>
                                <CallOutcomeBadge outcome={call.outcome} />
                            </dd>
                        </div>
                        <div>
                            <dt>Duration</dt>
                            <dd>
                                <CallDuration seconds={call.durationSeconds} />
                            </dd>
                        </div>
                        <div>
                            <dt>Employee</dt>
                            <dd>{call.employee?.name || "—"}</dd>
                        </div>
                        <div>
                            <dt>Lead</dt>
                            <dd>
                                {call.lead
                                    ? `${call.lead.leadNumber} · ${call.lead.firstName} ${call.lead.lastName}`
                                    : "Not linked"}
                            </dd>
                        </div>
                        <div>
                            <dt>Branch</dt>
                            <dd>{call.branch?.name || "—"}</dd>
                        </div>
                    </dl>
                    {call.notes && (
                        <div className="mc-sublist">
                            <h3>Notes</h3>
                            <p className="mc-panel-lead">{call.notes}</p>
                        </div>
                    )}
                    <div className="mc-modal-actions">
                        <Link to={`/calls/${call.id}`} className="mc-btn-primary mc-btn-inline mc-link-btn">
                            Open Full Call Page
                        </Link>
                    </div>
                </div>
            )}
        </Modal>
    );
}
