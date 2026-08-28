import React from 'react';

export const CourseCard = ({ title, author, description, progress, image }) => {
    return (
        <div className="course-card">
            <div className="course-image">
                <img src={image} alt={title} />
            </div>
            <div className="course-content">
                <h3 className="course-title">{title}</h3>
                <p className="course-author">{author}</p>

                <p className="course-description">{description}</p>

                <div className="progress-section">
                    <div className="progress-header">
                        <span>Progress</span>
                        <span>{progress}%</span>
                    </div>
                    <div className="progress-bar-bg">
                        <div
                            className="progress-bar-fill"
                            style={{ width: `${progress}%` }}
                        ></div>
                    </div>
                </div>

                <button className="btn-course">
                    {progress > 0 ? 'Continue Learning' : 'Start Course'}
                </button>
            </div>
        </div>
    );
};
