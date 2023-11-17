#ifndef MISSIONSELECTION_H
#define MISSIONSELECTION_H

#include <QWidget>

namespace Ui {
class MissionSelection;
}

class MissionSelection : public QWidget
{
    Q_OBJECT

    enum { // Columns for Mission Selection Page Fields
        // COL_BRIEF,
        COL_CODE = 0,
        COL_MARK,
        COL_ROCKET_MODEL,
        COL_COORDINATE,
        COL_METHOD,
        COL_LAUNCH_POINT,
        COL_LAUNCH_AZIMUTH,
        // COL_LAUNCH_LONGITUDE,
        // COL_LAUNCH_LATITUDE,
        // COL_LAUNCH_ALTITUDE,
        COL_LAUNCH_TIME = 7,
    };

public:
    explicit MissionSelection(QWidget *parent = nullptr);
    ~MissionSelection();

public slots:
    void search(const QString &str);
    void refresh(const QString &str);
    void jump();

signals:
    void selected(int row);

private:
    Ui::MissionSelection *ui;
};

#endif // MISSIONSELECTION_H
